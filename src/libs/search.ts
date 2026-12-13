/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import { App, Plugin, TAbstractFile, TFile } from 'obsidian';
import { resolveQuery } from './queries.js';

/** Comparison operators supported by a {@link Condition}, matching Bases property filters. */
export type Operator =
  | 'is' | 'isNot'
  | 'startsWith' | 'doesNotStartWith'
  | 'endsWith' | 'doesNotEndWith'
  | 'isEmpty' | 'isNotEmpty'
  | 'contains' | 'doesNotContain'
  | 'containsAllOf' | 'doesNotContainAllOf'
  | 'containsAnyOf' | 'doesNotContainAnyOf';

/** A single frontmatter property test. */
export interface Condition {
  /** Frontmatter property name (case-insensitive). */
  property: string;
  /** Operator to apply. */
  op: Operator;
  /** Target value(s). Omitted for `isEmpty` and `isNotEmpty`. */
  value?: string | string[];
}

/** A logical group combining child nodes with `and`, `or`, or `not`. */
export interface Group {
  op: 'and' | 'or' | 'not';
  children: QueryNode[];
}

/** A node in a query tree: either a {@link Condition} or a {@link Group}. */
export type QueryNode = Condition | Group;

/** A declarative query: an optional filter tree and an optional sort. */
export interface QueryDef {
  /** Filter tree. When omitted, all indexed files match. */
  where?: QueryNode;
  /** Sort key (a property name, `basename`, or `path`) and direction. */
  sort?: { key: string; direction: 'asc' | 'desc' };
}

/**
 * DFile stores path, basename, frontmatter, and body. `tFile` is null when,
 * for example, storing CSV import rows without an associated existing vault file.
 */
export interface DFile {
  tFile: TFile | null;
  path: string;
  basename: string;
  fm: Record<string, any>;
  body: string;
}

/**
 * Reads Obsidian's "Excluded files" setting (`userIgnoreFilters`).
 * Entries written as `/pattern/flags` become regexes; all others are path prefixes.
 * @param app - Obsidian App instance.
 * @returns The prefix strings and compiled regexes.
 */
function readExcludeFilters(app: App): { prefixes: string[]; regexes: RegExp[] } {
  const raw = (app.vault as any).getConfig('userIgnoreFilters') as string[] | null;
  const prefixes: string[] = [];
  const regexes: RegExp[] = [];
  for (const entry of raw ?? []) {
    const m = /^\/(.+)\/([a-z]*)$/.exec(entry);
    const pattern = m?.[1];
    if (pattern !== undefined) {
      try { regexes.push(new RegExp(pattern, m?.[2] ?? '')); } catch { /* skip invalid regex */ }
    } else if (entry) {
      prefixes.push(entry);
    }
  }
  return { prefixes, regexes };
}

/** Numeric, base-sensitivity collator: orders 1, 2, ... 10, 12, ... 20. */
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Maps each negated operator to its positive counterpart. */
const NEGATION: Partial<Record<Operator, Operator>> = {
  isNot: 'is',
  doesNotStartWith: 'startsWith',
  doesNotEndWith: 'endsWith',
  isEmpty: 'isNotEmpty',
  doesNotContain: 'contains',
  doesNotContainAllOf: 'containsAllOf',
  doesNotContainAnyOf: 'containsAnyOf',
};

/**
 * Normalizes a string for comparison: NFC, strips variation selectors and
 * zero-width characters, trims, and lowercases.
 * @param s - Input string.
 * @returns The normalized string.
 */
function normalize(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[\uFE00-\uFE0F\u200B\uFEFF]/g, '')
    .trim()
    .toLowerCase();
}

/**
 * Extracts the normalized link target from a value, stripping brackets,
 * alias, heading, block reference, folder path, and `.md` extension.
 * @param s - A raw value such as `[[Folder/Note#Heading|Alias]]`.
 * @returns The normalized basename-style link target.
 */
function linkForm(s: string): string {
  let inner = /\[\[([^\]]*)\]\]/.exec(s)?.[1] ?? s;
  inner = inner.replace(/[|#^].*$/, '');
  inner = inner.slice(inner.lastIndexOf('/') + 1);
  inner = inner.replace(/\.md$/i, '');
  return normalize(inner);
}

/**
 * Recursively flattens a frontmatter value into trimmed, non-empty strings.
 * Null values and non-array objects are skipped.
 * @param v - Any frontmatter value.
 * @param out - Array that receives the flattened strings.
 */
function flatten(v: unknown, out: string[]): void {
  if (v === null || v === undefined) return;
  if (Array.isArray(v)) {
    for (const item of v) flatten(item, out);
    return;
  }
  if (typeof v === 'object') return;
  const s = String(v).trim();
  if (s) out.push(s);
}

/**
 * Type guard distinguishing a {@link Group} from a {@link Condition}.
 * @param n - Query node.
 */
function isGroup(n: QueryNode): n is Group {
  return 'children' in n;
}

/**
 * Returns the union of several file sets.
 * @param sets - Sets to merge.
 * @returns A new set; inputs are not modified.
 */
function union(sets: Iterable<Set<TFile>>): Set<TFile> {
  const out = new Set<TFile>();
  for (const s of sets) for (const f of s) out.add(f);
  return out;
}

/**
 * Returns the intersection of several file sets, iterating the smallest first.
 * @param sets - Sets to intersect.
 * @returns A new set; empty if `sets` is empty.
 */
function intersect(sets: Set<TFile>[]): Set<TFile> {
  const sorted = [...sets].sort((a, b) => a.size - b.size);
  const [smallest, ...rest] = sorted;
  const out = new Set<TFile>();
  if (!smallest) return out;
  for (const f of smallest) {
    if (rest.every(s => s.has(f))) out.add(f);
  }
  return out;
}

/** Per-file index data: normalized value keys and sort keys, by property. */
interface FileEntry {
  keys: Map<string, Set<string>>;
  sort: Map<string, string>;
}

/**
 * In-memory index of normalized frontmatter, keyed by `TFile`.
 * Maintains an inverted index (property → value → files) for set-based queries.
 */
export class FrontmatterIndex {
  private files = new Map<TFile, FileEntry>();
  private inv = new Map<string, Map<string, Set<TFile>>>();
  private nonEmpty = new Map<string, Set<TFile>>();
  private all = new Set<TFile>();
  private byBasename = new Map<string, TFile>();
  private excludes: { prefixes: string[]; regexes: RegExp[] } = { prefixes: [], regexes: [] };

  /** @param app - Obsidian App instance. */
  constructor(private app: App) {}

  /**
   * Tests a path against the loaded exclusion filters.
   * @param path - Vault-relative file path.
   */
  private isExcluded(path: string): boolean {
    for (const p of this.excludes.prefixes) if (path.startsWith(p)) return true;
    for (const r of this.excludes.regexes) if (r.test(path)) return true;
    return false;
  }

  /** Reloads exclusion filters and rebuilds the entire index from the vault. */
  fullBuild(): void {
    this.excludes = readExcludeFilters(this.app);
    this.files.clear();
    this.inv.clear();
    this.nonEmpty.clear();
    this.all.clear();
    this.byBasename.clear();
    for (const file of this.app.vault.getMarkdownFiles()) {
      this.byBasename.set(file.basename.toLowerCase(), file);
      this.indexFile(file);
    }
  }

  /**
   * Looks up a file by basename using the index's basename map.
   * @param basename - Basename without extension.
   * @returns The matching file, or null.
   */
  resolveBasename(basename: string): TFile | null {
    return this.byBasename.get(normalize(basename)) ?? null;
  }

  /**
   * Adds a file to the basename map.
   * @param file - The file to register.
   */
  registerBasename(file: TFile): void {
    this.byBasename.set(file.basename.toLowerCase(), file);
  }

  /**
   * Updates the basename map and re-indexes a renamed file.
   * @param file - The renamed file.
   * @param oldPath - The file's previous path.
   */
  handleRename(file: TFile, oldPath: string): void {
    const oldName = (oldPath.split('/').pop() ?? '').replace(/\.md$/i, '').toLowerCase();
    if (this.byBasename.get(oldName) === file) this.byBasename.delete(oldName);
    this.registerBasename(file);
    this.indexFile(file);
  }

  /**
   * Removes a deleted file from the basename map and the index.
   * @param file - The deleted file.
   */
  handleDelete(file: TFile): void {
    const name = file.basename.toLowerCase();
    if (this.byBasename.get(name) === file) this.byBasename.delete(name);
    this.removeFile(file);
  }

  /**
   * (Re)indexes one file from the metadata cache. Excluded files, non-markdown
   * files, and files without parseable frontmatter are not indexed.
   * @param file - The file to index.
   */
  indexFile(file: TFile): void {
    this.removeFile(file);
    if (file.extension !== 'md' || this.isExcluded(file.path)) return;
    const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
    if (!fm) return;

    const entry: FileEntry = { keys: new Map(), sort: new Map() };
    for (const [name, raw] of Object.entries(fm)) {
      if (name === 'position') continue;
      const prop = name.toLowerCase();
      const vals: string[] = [];
      flatten(raw, vals);
      const keys = entry.keys.get(prop) ?? new Set<string>();
      for (const v of vals) {
        const a = normalize(v);
        const b = linkForm(v);
        if (a) keys.add(a);
        if (b) keys.add(b);
      }
      if (!keys.size) continue;
      entry.keys.set(prop, keys);
      const first = vals[0];
      if (first !== undefined && !entry.sort.has(prop)) {
        entry.sort.set(prop, linkForm(first) || normalize(first));
      }
    }

    this.files.set(file, entry);
    this.all.add(file);
    for (const [prop, keys] of entry.keys) {
      let m = this.inv.get(prop);
      if (!m) { m = new Map(); this.inv.set(prop, m); }
      for (const k of keys) {
        let s = m.get(k);
        if (!s) { s = new Set(); m.set(k, s); }
        s.add(file);
      }
      let ne = this.nonEmpty.get(prop);
      if (!ne) { ne = new Set(); this.nonEmpty.set(prop, ne); }
      ne.add(file);
    }
  }

  /**
   * Removes a file from all index structures.
   * @param file - The file to remove.
   */
  removeFile(file: TFile): void {
    const entry = this.files.get(file);
    if (!entry) return;
    for (const [prop, keys] of entry.keys) {
      const m = this.inv.get(prop);
      if (m) {
        for (const k of keys) {
          const s = m.get(k);
          if (s) {
            s.delete(file);
            if (!s.size) m.delete(k);
          }
        }
      }
      this.nonEmpty.get(prop)?.delete(file);
    }
    this.files.delete(file);
    this.all.delete(file);
  }

  /**
   * Runs a query against the index.
   * @param q - The query definition.
   * @returns Matching files, sorted if `q.sort` is set.
   */
  query(q: QueryDef): TFile[] {
    const matched = q.where ? this.evalNode(q.where) : this.all;
    const results = [...matched];
    if (q.sort) this.sortFiles(results, q.sort.key, q.sort.direction);
    return results;
  }

  /**
   * Evaluates a query node to a set of matching files.
   * @param node - A condition or group.
   */
  private evalNode(node: QueryNode): Set<TFile> {
    if (!isGroup(node)) return this.evalCondition(node);
    const kids = node.children.map(c => this.evalNode(c));
    if (node.op === 'and') return kids.length ? intersect(kids) : new Set(this.all);
    if (node.op === 'or') return union(kids);
    return this.complement(union(kids));
  }

  /**
   * Evaluates one condition. Negated operators are the complement of their positive form.
   * @param c - The condition.
   */
  private evalCondition(c: Condition): Set<TFile> {
    const prop = c.property.toLowerCase();
    const targets = c.value === undefined ? [] : Array.isArray(c.value) ? c.value : [c.value];
    const positiveOp = NEGATION[c.op];
    if (positiveOp) return this.complement(this.positive(prop, positiveOp, targets));
    return this.positive(prop, c.op, targets);
  }

  /**
   * Returns all indexed files not in the given set.
   * @param s - Set to invert.
   */
  private complement(s: Set<TFile>): Set<TFile> {
    const out = new Set<TFile>();
    for (const f of this.all) if (!s.has(f)) out.add(f);
    return out;
  }

  /**
   * Returns the comparison forms (normalized raw and link target) of a target value.
   * @param t - Target value.
   */
  private forms(t: string): string[] {
    return [...new Set([normalize(t), linkForm(t)].filter(Boolean))];
  }

  /**
   * Looks up files whose property has an exact value matching the target.
   * @param inv - Inverted index for one property.
   * @param target - Target value.
   */
  private isSet(inv: Map<string, Set<TFile>> | undefined, target: string): Set<TFile> {
    if (!inv) return new Set();
    const out = new Set<TFile>();
    for (const f of this.forms(target)) {
      const s = inv.get(f);
      if (s) for (const file of s) out.add(file);
    }
    return out;
  }

  /**
   * Scans the distinct values of a property and unions the files for matching values.
   * @param inv - Inverted index for one property.
   * @param pred - Predicate applied to each distinct value.
   */
  private scan(inv: Map<string, Set<TFile>> | undefined, pred: (k: string) => boolean): Set<TFile> {
    const out = new Set<TFile>();
    if (!inv) return out;
    for (const [k, s] of inv) {
      if (pred(k)) for (const f of s) out.add(f);
    }
    return out;
  }

  /**
   * Evaluates a positive (non-negated) operator for one property.
   * @param prop - Lowercase property name.
   * @param op - Positive operator.
   * @param targets - Target values.
   */
  private positive(prop: string, op: Operator, targets: string[]): Set<TFile> {
    const inv = this.inv.get(prop);
    if (op === 'isNotEmpty') return this.nonEmpty.get(prop) ?? new Set();
    const first = targets[0];
    if (first === undefined) return new Set();

    switch (op) {
      case 'is':
        return this.isSet(inv, first);
      case 'startsWith': {
        const f = this.forms(first);
        return this.scan(inv, k => f.some(t => k.startsWith(t)));
      }
      case 'endsWith': {
        const f = this.forms(first);
        return this.scan(inv, k => f.some(t => k.endsWith(t)));
      }
      case 'contains': {
        const f = this.forms(first);
        return this.scan(inv, k => f.some(t => k.includes(t)));
      }
      case 'containsAnyOf':
        return union(targets.map(t => this.isSet(inv, t)));
      case 'containsAllOf':
        return intersect(targets.map(t => this.isSet(inv, t)));
      default:
        return new Set();
    }
  }

  /**
   * Gets a file's sort key. Missing values return null.
   * @param file - The file.
   * @param key - Property name, `basename`, or `path`.
   */
  private sortKey(file: TFile, key: string): string | null {
    const k = key.toLowerCase();
    if (k === 'basename') return file.basename.toLowerCase();
    if (k === 'path') return file.path.toLowerCase();
    return this.files.get(file)?.sort.get(k) ?? null;
  }

  /**
   * Sorts files in place with the numeric collator. Files missing the key sort last.
   * @param list - Files to sort.
   * @param key - Sort key.
   * @param direction - `asc` or `desc`.
   */
  private sortFiles(list: TFile[], key: string, direction: 'asc' | 'desc'): void {
    const dir = direction === 'asc' ? 1 : -1;
    const keyed = list.map(f => ({ f, k: this.sortKey(f, key) }));
    keyed.sort((a, b) => {
      if (a.k === null && b.k === null) return 0;
      if (a.k === null) return 1;
      if (b.k === null) return -1;
      return collator.compare(a.k, b.k) * dir;
    });
    keyed.forEach((item, i) => { list[i] = item.f; });
  }
}

/** Owns the frontmatter index, wires its events to a host plugin, and runs queries. */
export class QueryEngine {
  index: FrontmatterIndex;
  private resolvedOnce = false;

  /** @param plugin - The host plugin that registers the events. */
  constructor(private plugin: Plugin) {
    this.index = new FrontmatterIndex(plugin.app);
  }

  /** Builds the index and registers the vault and metadata events that keep it current. */
  register(): void {
    const { app } = this.plugin;

    app.workspace.onLayoutReady(() => this.index.fullBuild());

    this.plugin.registerEvent(
      app.metadataCache.on('resolved', () => {
        if (this.resolvedOnce) return;
        this.resolvedOnce = true;
        this.index.fullBuild();
      })
    );

    this.plugin.registerEvent(
      app.metadataCache.on('changed', (file: TFile) => this.index.indexFile(file))
    );

    this.plugin.registerEvent(
      app.vault.on('create', (f: TAbstractFile) => {
        if (f instanceof TFile && f.extension === 'md') this.index.registerBasename(f);
      })
    );

    this.plugin.registerEvent(
      app.vault.on('rename', (f: TAbstractFile, oldPath: string) => {
        if (f instanceof TFile && f.extension === 'md') this.index.handleRename(f, oldPath);
      })
    );

    this.plugin.registerEvent(
      app.vault.on('delete', (f: TAbstractFile) => {
        if (f instanceof TFile) this.index.handleDelete(f);
      })
    );
  }

  /**
   * Runs a query and returns the matching files.
   * @param query - A library query name or a full query definition.
   */
  getTFilesFromQuery(query: string | QueryDef): TFile[] {
    const def = resolveQuery(query);
    return def ? this.index.query(def) : [];
  }

  /**
   * Runs a query and wraps each result in a DFile.
   * @param query - A library query name or a full query definition.
   */
  getDFilesFromQuery(query: string | QueryDef): DFile[] {
    return this.getTFilesFromQuery(query).map(f => this.getDFileFromTFile(f));
  }

  /**
   * Wraps a TFile in a DFile using the current metadata cache. Body is left empty.
   * @param tFile - The vault file.
   */
  getDFileFromTFile(tFile: TFile): DFile {
    return {
      tFile,
      path: tFile.path,
      basename: tFile.basename,
      fm: this.plugin.app.metadataCache.getFileCache(tFile)?.frontmatter ?? {},
      body: '',
    };
  }

  /**
   * Looks up a file by basename through the index.
   * @param basename - Basename without extension.
   */
  getTFileFromBasename(basename: string): TFile | null {
    return this.index.resolveBasename(basename);
  }
}

let engine: QueryEngine | null = null;

/**
 * Creates the engine for a plugin and starts its event wiring. Call once in `onload`.
 * @param plugin - The host plugin.
 * @returns The engine.
 */
export function initSearch(plugin: Plugin): QueryEngine {
  engine = new QueryEngine(plugin);
  engine.register();
  return engine;
}

/**
 * Runs a query and returns DFiles. Returns an empty list before `initSearch` has run.
 * @param query - A library query name or a full query definition.
 */
export function getDFilesFromQuery(query: string | QueryDef): DFile[] {
  return engine ? engine.getDFilesFromQuery(query) : [];
}

/**
 * Runs a query and returns TFiles. Returns an empty list before `initSearch` has run.
 * @param query - A library query name or a full query definition.
 */
export function getTFilesFromQuery(query: string | QueryDef): TFile[] {
  return engine ? engine.getTFilesFromQuery(query) : [];
}

/**
 * Looks up a file by basename through the engine's index.
 * @param basename - Basename without extension.
 */
export function getTFileFromBasename(basename: string): TFile | null {
  return engine ? engine.getTFileFromBasename(basename) : null;
}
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
import { DFile, QueryDef } from './types.js';
import { FrontmatterIndex } from './index.js';
import { linkForm } from './utils.js';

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
    return this.getTFilesFromQuery(query).map((f) => getDFileFromTFile(f));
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
let appRef: App | null = null;

export function initSearch(plugin: Plugin): QueryEngine {
  appRef = plugin.app;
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

/**
 * Wraps a TFile in a DFile using the current metadata cache. Body is left empty.
 * @param tFile - The vault file.
 */
export function getDFileFromTFile(tFile: TFile): DFile {
  return {
    tFile,
    path: tFile.path,
    basename: tFile.basename,
    fm: appRef?.metadataCache.getFileCache(tFile)?.frontmatter ?? {},
    body: '',
  };
}

/**
 * Looks up a file by basename or wikilink (`[[Note|Alias]]`) and wraps it in a DFile.
 * @param name - A basename or a wikilink value.
 * @returns The DFile, or null if no file matches.
 */
export function getDFileFromBasename(name: string): DFile | null {
  const file = getTFileFromBasename(linkForm(name));
  return file ? getDFileFromTFile(file) : null;
}
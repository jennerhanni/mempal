/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/


import ejs from 'ejs';
import type { App } from 'obsidian';


import type { DFile, MemPalSettings } from './types.js';
import { resolveQuery } from './queries.js';
import { getDFilesFromQuery } from './search.js';
import { displayName, isoDate, resolveLayoutPath, stripEmoji } from './utils.js';


const CLUSTER_RE = /\[\s*(@[^[\]]+)\]/g;
const ITEM_RE = /^@([A-Za-z0-9_][\w:.#$%&+?<>~/-]*)\s*(?:,\s*(.*))?$/;


interface CiteItem { key: string; locator: string }


/** "1" -> "p. 1", "4-5" -> "pp. 4–5", "{p. 62}" or "ch. 3" -> as written. */
export function formatLocator(raw: string | undefined): string {
  const s = (raw ?? '').trim().replace(/^\{(.*)\}$/, '$1').trim();
  if (!s) return '';
  if (/^\d+[a-z]?$/i.test(s)) return `p. ${s}`;
  if (/^\d+\s*[-–—]\s*\d+$/.test(s)) return `pp. ${s.replace(/\s*[-–—]\s*/, '–')}`;
  return s;
}


/** Parses the inside of "[@a, 1; @b]" into items, or null if any part is malformed. */
export function parseCluster(body: string): CiteItem[] | null {
  const items: CiteItem[] = [];
  for (const part of body.split(';')) {
    const m = ITEM_RE.exec(part.trim());
    if (!m?.[1]) return null;
    items.push({ key: m[1], locator: formatLocator(m[2]) });
  }
  return items;
}


/**
 * Creates the citation tools for one md() instance, so numbering and first/short form
 * run through the whole document. apply() turns [@key, 1] clusters in rendered HTML into numbered
 * superscript links and queues the endnote text, made by citation.ejs from the work note found by
 * its `citekey` property. endnotes() returns the queued notes as an <ol> and empties the queue.
 */
export function makeCitations(app: App, settings: MemPalSettings) {
  const works = new Map<string, DFile | null>();
  const seen = new Set<string>();
  let counter = 0;
  let pending: { n: number; html: string }[] = [];


  /** Display names of a value (string or list of wikilinks), emoji removed. */
  const list = (v: unknown): string[] =>
    ([v] as unknown[]).flat(Infinity)
      .filter((x) => x !== null && x !== undefined && String(x).trim() !== '')
      .map((x) => stripEmoji(displayName(String(x))));
  const names = (v: unknown): string => list(v).join(', ');


  const findWork = (key: string): DFile | null => {
    if (works.has(key)) return works.get(key) ?? null;
    const q = resolveQuery('property-match', { property: 'citekey', op: 'is', value: key });
    const hits = q ? getDFilesFromQuery(q) : [];
    if (hits.length !== 1) console.warn(`MemPal: citekey ${key} matched ${hits.length} notes`);
    const work = hits.length === 1 ? hits[0] ?? null : null;
    works.set(key, work);
    return work;
  };


  const formatItem = async (layoutPath: string, item: CiteItem, n: number): Promise<string | null> => {
    const work = findWork(item.key);
    if (!work) return null;
    const first = !seen.has(item.key);
    const html = await ejs.renderFile(
      layoutPath,
      { work, fm: work.fm, key: item.key, locator: item.locator, first, n, helpers: { list, names, isoDate } },
      { async: true },
    );
    seen.add(item.key);
    return html.trim();
  };


  async function apply(el: HTMLElement): Promise<void> {
    const nodes: Text[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const t = node as Text;
      if (/\[\s*@/.test(t.data) && !t.parentElement?.closest('code, pre')) nodes.push(t);
    }
    if (!nodes.length) return;


    const layout = resolveLayoutPath(app, settings, 'citation.ejs');
    if (layout.error !== null) {
      console.warn(`MemPal: citations skipped: ${layout.error}`);
      return;
    }


    for (const t of nodes) {
      const frag = document.createDocumentFragment();
      let last = 0;
      let changed = false;


      for (const m of t.data.matchAll(CLUSTER_RE)) {
        const items = parseCluster(m[1] ?? '');
        if (!items) continue;


        const n = counter + 1;
        const htmls: string[] = [];
        for (const item of items) {
          const h = await formatItem(layout.layoutPath, item, n);
          if (h === null) break;
          htmls.push(h);
        }
        if (htmls.length !== items.length) continue;


        counter = n;
        pending.push({ n, html: htmls.join('; ') });


        const sup = document.createElement('sup');
        sup.className = 'cite';
        const a = document.createElement('a');
        a.id = `fnref-${n}`;
        a.setAttribute('href', `#fn-${n}`);
        a.setAttribute('epub:type', 'noteref');
        a.textContent = String(n);
        sup.append(a);


        frag.append(t.data.slice(last, m.index ?? 0), sup);
        last = (m.index ?? 0) + m[0].length;
        changed = true;
      }


      if (!changed) continue;
      frag.append(t.data.slice(last));
      t.replaceWith(frag);
    }
  }


  /** The queued endnotes as an ordered list, numbered to continue from the previous call. */
  function endnotes(): string {
    const first = pending[0];
    if (!first) return '';
    const items = pending.map(({ n, html }) =>
      `<li id="fn-${n}" epub:type="footnote">${html} <a class="endnote-back" href="#fnref-${n}">&#8617;&#xFE0E;</a></li>`,
    ).join('\n');
    pending = [];
    return `<ol class="endnotes" start="${first.n}">\n${items}\n</ol>`;
  }


  return { apply, endnotes };
}
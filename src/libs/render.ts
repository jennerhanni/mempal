/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import path from 'path';
import fs from 'fs';

import { 
  App, 
  getFrontMatterInfo, 
  getLinkpath, 
  MarkdownRenderer,
  parseLinktext,
  resolveSubpath,
  TFile
} from 'obsidian';

import type { DFile, MemPalSettings } from './types.js';
import { resolveQuery } from './queries.js';
import { getDFilesFromQuery, getDFileFromBasename } from './search.js';
import { flatten, getEntryFile, makeLink } from './utils.js';
import { makeCitations } from './citations.js';

import { 
  absolutizeCssUrls,
  displayName,
  encodePath,
  getFontFamilies,
  getGlobalFolder,
  getVaultRoot, 
  getViewPaths, 
  getZoteroCollectionUrl, 
  hasLink, 
  isoDate, 
  IMAGE_EXTENSIONS, 
  LEAF_SCOPE_CLASS,
  linkForm, 
  scopeCss,
  slugifyHeading,
  stripEmoji,
  stripEmojiText,
  wikilinkTarget,
  zoteroAssetUrl
} from './utils.js';

import { MdContext } from './types.js';

type QueryArgs = Parameters<typeof resolveQuery>[1];

/** Finds every file whose publishTo contains the site's basename. */
export function getSiteFiles(site: DFile): DFile[] {
  const q = resolveQuery('property-match', {
    property: 'publishTo', op: 'contains', value: site.basename,
  });
  return q ? getDFilesFromQuery(q) : [];
}

/** The files in a job's `contains` list, in print order, with bodies loaded. Unresolved entries are skipped. */
export async function getJobFiles(app: App, job: DFile): Promise<DFile[]> {
  const names: string[] = [];
  flatten(job.fm.contains, names);
  const out: DFile[] = [];
  for (const name of names) {
    const f = getDFileFromBasename(name);
    if (!f) {
      console.warn(`MemPal: ${job.basename}: contains "${name}" not found`);
      continue;
    }
    await loadBody(app, f);
    out.push(f);
  }
  return out;
}

/** Maps each chapter's path to its anchor id in the combined document: ch-1, ch-2, ... */
export function getJobDestMap(files: DFile[]): Map<string, string> {
  return new Map(files.map((f, i) => [f.path, `ch-${i + 1}`]));
}

/**
 * Creates the build's mediaUrl(file): returns the file's site URL and records it in the registry
 * (url -> vault path) so the build can link it into staging after rendering.
 * Zotero files keep their mirrored path; other files go to asset/img/<name>.
 */
export function makeBuildMediaUrl(settings: MemPalSettings, registry: Map<string, string>) {
  return (f: TFile): string => {
    const url = zoteroAssetUrl(settings, f.path) ?? `asset/img/${encodePath(f.name)}`;
    const prev = registry.get(url);
    if (prev && prev !== f.path) console.warn(`MemPal: ${url} claimed by both ${prev} and ${f.path}`);
    registry.set(url, f.path);
    return url;
  };
}

/** Loads one file's body (everything after the frontmatter) onto its DFile. */
export async function loadBody(app: App, f: DFile): Promise<void> {
  if (!f.tFile) return;
  const raw = await app.vault.cachedRead(f.tFile);
  f.body = raw.slice(getFrontMatterInfo(raw).contentStart);
}

/**
 * Creates the media() template helper for one page. It turns a property value holding wikilinks,
 * such as hasMedia or thumbnail, into URLs: a string gives a string, an array gives an array.
 * Links that do not resolve to a file give '' (and are dropped from arrays).
 */
export function makeMedia(app: App, page: DFile, mediaUrl: (f: TFile) => string) {
  const one = (v: unknown): string => {
    const link = wikilinkTarget(v);
    if (!link) return '';
    const file = app.metadataCache.getFirstLinkpathDest(link, page.path);
    if (!file) {
      console.warn(`MemPal: media link not found: ${link} (in ${page.path})`);
      return '';
    }
    return mediaUrl(file);
  };

  return (value: unknown): string | string[] =>
    Array.isArray(value) ? value.flat(Infinity).map(one).filter(Boolean) : one(value);
}

/**
 * Builds the lookup functions templates can call. Create one per build or render,
 * so the query cache is shared across pages and starts fresh each time.
 */
export function makeHelpers(app: App, settings: MemPalSettings, site: DFile) {
  const cache = new Map<string, DFile[]>();

  const helpers = {
    /** Run a named library query, e.g. helpers.query('property-match', {...}). */
    query(name: string, args: QueryArgs): DFile[] {
      const key = JSON.stringify([name, args]);
      if (!cache.has(key)) {
        const q = resolveQuery(name, args);
        cache.set(key, q ? getDFilesFromQuery(q) : []);
      }
      return cache.get(key)!;
    },

    /** Asset-relative paths of the files in one asset subfolder, e.g. assets('img'). */
    assets(dir: string): string[] {
      const folder = path.join(getViewPaths(app, settings, site).asset, dir);
      if (!fs.existsSync(folder)) return [];
      return fs.readdirSync(folder).filter((n) => !n.startsWith('.')).map((n) => `asset/${dir}/${n}`);
    },
    
    /** Pages whose `property` links to the given basename. */
    linkedTo(property: string, basename: string): DFile[] {
      return helpers.query('property-match', { property, op: 'contains', value: basename });
    },

    hasLink,
    isoDate,
    linkForm,
    getZoteroCollectionUrl
  };
  return helpers;
}

/** The single data object handed to layout.ejs, for both the site build and the leaf. */
export function buildRenderData(
  app: App,
  settings: MemPalSettings,
  site: DFile,
  page: DFile,
  files: DFile[],
  destMap: Map<string, string>,
  md: ReturnType<typeof makeMarkdown>,
  mode: 'leaf' | 'build',
  mediaUrl: (f: TFile) => string,
  helpers = makeHelpers(app, settings, site),
  combined = false
) {
  const paths = getViewPaths(app, settings, site);
  return {
    site,
    page,
    entryFile: getEntryFile(site, files),
    fm: page.fm,
    body: page.body,
    files,
    paths,
    viewsRootFolder: settings.viewsRootFolder,
    viewHtmlFolder: paths.html,
    globalEjsFolder: path.join(getGlobalFolder(app, settings), 'ejs'),
    viewPartial: (slug: string, kind: 'header' | 'footer') =>
      path.join(
        getVaultRoot(app),
        settings.viewsRootFolder || 'Views',
        slug,
        '1-html',
        `${slug}-${kind}.ejs`,
      ),
    zoteroUrl: getZoteroCollectionUrl(site.fm),
    mode,
    helpers: {
      ...helpers, 
      md, 
      css: makeCss(app, settings, site, mode),
      link: makeLink(mode),
            href: (f: DFile) => {
        const dest = destMap.get(f.path);
        if (!dest) return '';
        return combined ? `#${dest}` : `${dest}.html`;
      },
      anchor: (f: DFile) => destMap.get(f.path) ?? '',
      fonts: makeFonts(app, settings, site, mode),
      media: makeMedia(app, page, mediaUrl),
      label: (v: unknown): string | string[] => {
        const one = (x: unknown): string => {
          const text = typeof x === 'object' && x !== null && 'basename' in x
            ? String((x as DFile).basename)
            : displayName(String(x ?? ''));
          return settings.stripEmojis ? stripEmoji(text) : text;
        };
        return Array.isArray(v) ? v.flat(Infinity).map(one) : one(v);
      },
      endnotes: md.endnotes,
    }
  };
}

function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Renders a non-image embed (![[note]], ![[note#Heading]], ![[note#^block]]) to an HTML string.
 * The note, heading section or block is rendered through `render`, wrapped in
 * <div class="embed <slug>-embed"> with a title <div class="embed-title <slug>-embed-title">.
 * The slug is the note's `slug` property, or its slugified name. `chain` holds the notes already
 * being embedded; a repeat stops with an error. Any failure returns an error element and warns.
 */
export async function renderEmbed(
  app: App,
  link: string,
  sourcePath: string,
  chain: string[],
  stripEmojis: boolean | undefined,
  render: (text: string, sourcePath: string, chain: string[]) => Promise<string>,
): Promise<string> {
  const fail = (reason: string): string => {
    console.warn(`MemPal: embed ![[${link}]] in ${sourcePath}: ${reason}`);
    return `<div class="embed embed-error">Embed error: ![[${escHtml(link)}]] ${escHtml(reason)}</div>`;
  };

  const { path: linkPath, subpath } = parseLinktext(link.split('|')[0] ?? '');
  const file = linkPath
    ? app.metadataCache.getFirstLinkpathDest(linkPath, sourcePath)
    : app.vault.getFileByPath(sourcePath);
  if (!file) return fail('not found');
  if (file.extension.toLowerCase() !== 'md') return fail(`unsupported embed type .${file.extension}`);
  if (chain.includes(file.path)) return fail('is circular');

  const raw = await app.vault.cachedRead(file);
  let text = raw;
  if (subpath) {
    const cache = app.metadataCache.getFileCache(file);
    const sub = cache ? resolveSubpath(cache, subpath) : null;
    if (!sub) return fail(`section "${subpath}" not found`);
    text = raw.slice(sub.start.offset, sub.end?.offset ?? raw.length);
  }

  const body = await render(text, file.path, [...chain, file.path]);

  const fmSlug = app.metadataCache.getFileCache(file)?.frontmatter?.slug;
  const slug = (typeof fmSlug === 'string' && fmSlug.trim() ? fmSlug.trim() : slugifyHeading(file.basename))
    .toLowerCase().replace(/[^\w-]+/g, '-') || 'note';
  const name = displayName(file.basename);
  const title = escHtml(stripEmojis ? stripEmoji(name) : name);

  return `<div class="embed ${slug}-embed">` +
    `<div class="embed-title ${slug}-embed-title">${title}</div>` +
    `${body}</div>`;
}

/**
 * Creates the md() template helper for one page. md() renders markdown to an HTML string.
 * It accepts a string or a DFile (body loaded on demand), so templates choose what to render.
 * Create one per page so heading ids stay unique across calls.
 */
export function makeMarkdown(ctx: MdContext) {
  const { app, component, mode, page, destMap, imageUrl, stripEmojis, combined, settings } = ctx;
  const usedIds = new Set<string>();
  const citations = settings ? makeCitations(app, settings) : null;


  async function md(
    src: string | DFile,
    sourcePath = page.path,
    chain: string[] = [typeof src === 'string' ? sourcePath : src.path],
  ): Promise<string> {
    const raw = typeof src === 'string'
      ? src
      : src.body || (src.tFile ? await app.vault.cachedRead(src.tFile) : '');
    const text = raw.slice(getFrontMatterInfo(raw).contentStart);

    const el = document.createElement('div');
    await MarkdownRenderer.render(app, text, el, sourcePath, component);

    // headings: unique ids so #fragment links work
    el.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((h) => {
      const base = slugifyHeading(h.getAttribute('data-heading') ?? h.textContent ?? '') || 'section';
      let id = base;
      let n = 1;
      while (usedIds.has(id)) id = `${base}-${n++}`;
      usedIds.add(id);
      h.id = id;
      if (stripEmojis) stripEmojiText(h);
    });

    // links: unpublished targets become plain text; in the build, hrefs point at destination files
    el.querySelectorAll<HTMLAnchorElement>('a.internal-link').forEach((a) => {
      if (stripEmojis) stripEmojiText(a);
      const [link, ...rest] = (a.getAttribute('data-href') ?? '').split('#');
      const frag = rest.pop() ?? '';
      const slug = frag && !frag.startsWith('^') ? `#${slugifyHeading(frag)}` : '';
      const target = link ? app.metadataCache.getFirstLinkpathDest(link, sourcePath) : null;
      const dest = target && destMap.get(target.path);

      if (link && !dest) { a.replaceWith(...Array.from(a.childNodes)); return; }
      if (mode === 'leaf') return;
      const href = combined
        ? (slug || (link ? `#${dest}` : ''))
        : (link ? `${dest}.html${slug}` : slug);
      a.setAttribute('href', href);
      a.removeAttribute('data-href');
      a.removeAttribute('target');
    });

    // embeds: images become plain <img>; anything else goes through the placeholder
    for (const span of Array.from(el.querySelectorAll('.internal-embed'))) {
      const link = span.getAttribute('src') ?? '';
      const file = app.metadataCache.getFirstLinkpathDest(getLinkpath(link), sourcePath);

      if (file && IMAGE_EXTENSIONS.includes(file.extension.toLowerCase())) {
        const img = document.createElement('img');
        img.setAttribute('data-mempal-src', await imageUrl(file));
        img.alt = span.getAttribute('alt') ?? file.basename;
        for (const k of ['width', 'height']) {
          const v = span.getAttribute(k);
          if (v) img.setAttribute(k, v);
        }
        span.replaceWith(img);
      } else {
        const html = await renderEmbed(app, link, sourcePath, chain, stripEmojis,
          (text, from, next) => md(text, from, next));
        const tpl = document.createElement('template');
        tpl.innerHTML = html;
        span.replaceWith(tpl.content);
      }
    }

    if (citations && chain.length <= 1) await citations.apply(el);

    return el.innerHTML.replace(/ data-mempal-src=/g, ' src=');
  }

  return Object.assign(md, { endnotes: () => citations?.endnotes() ?? '' });
}

/**
 * Creates the fonts() template helper: includes each includeFonts family's font.css.
 * In the build it returns <link> tags into the copied family folders. In the leaf it returns one
 * <style> block whose url()s point at asset/fonts/<Family>/, served from the global folder.
 */
export function makeFonts(app: App, settings: MemPalSettings, site: DFile, mode: 'leaf' | 'build') {
  const FONT_CSS = 'font.css';

  return function fonts(): string {
    const families = getFontFamilies(app, settings, site);
    if (!families.length) return '';
    if (mode === 'build') {
      return families.map((f) => `<link href="asset/fonts/${f}/${FONT_CSS}" rel="stylesheet" type="text/css">`).join('\n');
    }

    const root = path.join(getGlobalFolder(app, settings), 'fonts');
    const text = families.map((f) => {
      const file = path.join(root, f, FONT_CSS);
      if (fs.existsSync(file)) return absolutizeCssUrls(fs.readFileSync(file, 'utf8'), `asset/fonts/${f}`);
      console.warn(`MemPal: ${f} has no ${FONT_CSS}`);
      return '';
    }).join('\n');
    return `<style>${scopeCss(text, LEAF_SCOPE_CLASS)}</style>`;
  };
}

/**
 * Creates the css() template helper. In the build it returns <link> tags, as before.
 * In the leaf it returns one <style> block: the files' text in the given order, with relative
 * urls fixed and every selector scoped to LEAF_SCOPE_CLASS.
 */
export function makeCss(app: App, settings: MemPalSettings, site: DFile, mode: 'leaf' | 'build') {
  return function css(...names: string[]): string {
    const files = names.filter(Boolean);
    if (mode === 'build') {
      return files.map((n) => `<link href="asset/css/${n}" rel="stylesheet" type="text/css">`).join('\n');
    }

    const dirs = [
      getViewPaths(app, settings, site).css, 
      path.join(getGlobalFolder(app, settings), 'css')
    ];
    
    const text = files.map((n) => {
      const file = dirs.map((dir) => path.join(dir, n)).find((p) => fs.existsSync(p));
      if (file) return absolutizeCssUrls(fs.readFileSync(file, 'utf8'));
      console.warn(`MemPal: css file not found: ${n}`);
      return '';
    }).join('\n');
    return `<style>${scopeCss(text, LEAF_SCOPE_CLASS)}</style>`;
  };
}
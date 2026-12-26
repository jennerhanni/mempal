/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, execFile } from 'child_process';
import { promisify } from 'util';

import { App, FileSystemAdapter, normalizePath, Notice, Plugin, TFile } from "obsidian";
import { DFile, MemPalSettings } from "./types.js";

/**************************/
/* Deploy *****************/
/**************************/

/** True if emptying/overwriting this folder would be dangerous. */
export function isUnsafeFolder(folder: string, vaultRoot: string): boolean {
  const resolved = path.resolve(folder);
  const vault = path.resolve(vaultRoot);
  return (
    resolved === path.parse(resolved).root ||
    resolved === vault ||
    resolved.startsWith(vault + path.sep) ||
    vault.startsWith(resolved + path.sep) ||
    resolved === os.homedir() ||
    resolved.split(path.sep).filter(Boolean).length < 3
  );
}

/** Deletes everything inside a folder, keeping the folder itself. */
export async function emptyFolder(folder: string): Promise<void> {
  await fs.promises.mkdir(folder, { recursive: true });
  for (const entry of await fs.promises.readdir(folder)) {
    await fs.promises.rm(path.join(folder, entry), { recursive: true, force: true });
  }
}

const execFileAsync = promisify(execFile);

/** Recursively sets the group of a folder and everything inside it (Linux/macOS only). */
export async function chgrpRecursive(folder: string, group: string): Promise<void> {
  if (os.platform() === 'win32') return;
  await execFileAsync('chgrp', ['-R', group, folder]);
}

/**************************/
/* Open *******************/
/**************************/

/** Spawns the platform opener detached. Works for folders, files and URLs. */
function openWithSystem(target: string): void {
  const opener = os.platform() === 'darwin' ? 'open'
    : os.platform() === 'win32' ? 'explorer'
    : 'xdg-open';
  spawn(opener, [target], { detached: true, stdio: 'ignore' }).unref();
}

/** Opens a folder in the OS file manager, creating it first if missing. */
export function openPathInNativeApp(folderPath: string): void {
  if (!fs.existsSync(folderPath)) {
    fs.mkdirSync(folderPath, { recursive: true });
  }
  openWithSystem(folderPath);
}

/** Opens an existing local HTML file in the default browser. */
export function openHtmlFileInBrowser(filePath: string): void {
  if (!fs.existsSync(filePath)) {
    new Notice(`Not found (build first?): ${filePath}`);
    return;
  }
  openWithSystem(filePath);
}

/** Opens a web address in the default browser. Adds https:// if no scheme is given. */
export function openUrlInBrowser(url: string): void {
  const trimmed = url.trim();
  if (!trimmed) {
    new Notice('No URL set.');
    return;
  }
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (!/^https?:\/\//i.test(withScheme)) {
    new Notice(`Refusing to open non-web URL: ${withScheme}`);
    return;
  }
  openWithSystem(withScheme);
}

/**************************/
/* Files / Folder *********/
/**************************/

/** Absolute path of the vault's root folder. */
export function getVaultRoot(app: App): string {
  return (app.vault.adapter as FileSystemAdapter).getBasePath();
}

/** Absolute path of the global template folder, or '' if the setting is empty. */
export function getGlobalFolder(app: App, settings: MemPalSettings): string {
  const folder = String(settings.globalTemplateFolder ?? '').trim();
  if (!folder) return '';
  return path.isAbsolute(folder) ? folder : path.join(getVaultRoot(app), folder);
}

/** Markdown files directly inside the templates folder (no subfolders). */
export function getTemplateFiles(app: App, settings: MemPalSettings): TFile[] {
  const folder = normalizePath(settings.templatesSourceFolder);
  return app.vault
    .getMarkdownFiles()
    .filter((f) => f.parent?.path === folder);
}

/** Finds a markdown file by basename, ignoring variation selectors and case. */
export function findFileByBasename(app: App, name: string): TFile | null {
  const wanted = linkForm(name);
  if (!wanted) return null;
  return app.vault.getMarkdownFiles().find((f) => normalize(f.basename) === wanted) ?? null;
}

/** Absolute paths for a site's view folder and its subfolders. */
export function getViewPaths(app: App, settings: MemPalSettings, site: DFile) {
  const root = path.join(
    getVaultRoot(app),
    settings.viewsRootFolder || 'Views',
    String(site.fm.slug ?? ''),
  );
  const html = path.join(root, '1-html');
  const asset = path.join(html, 'asset');
  return {
    root,
    html,
    pdf: path.join(root, '2-pdf'),
    epub: path.join(root, '3-epub'),
    asset,
    img: path.join(asset, 'img'),
    css: path.join(asset, 'css'),
    js: path.join(asset, 'js'),
  };
}

/** Resolves and verifies the global layout.ejs path; returns an error message on failure. */
export function resolveLayoutPath(
  app: App,
  settings: MemPalSettings,
  fileName = 'layout.ejs',
): { layoutPath: string; error: null } | { layoutPath: null; error: string } {
  const base = getGlobalFolder(app, settings);
  if (!base) return { layoutPath: null, error: 'globalTemplateFolder is not set.' };
  const layoutPath = path.join(base, 'ejs', fileName);

  if (!fs.existsSync(layoutPath)) {
    return { layoutPath: null, error: `${fileName} not found at ${layoutPath}` };
  }
  return { layoutPath, error: null };
}

/** Global subfolders whose files are served as asset/<dir>/... in every site. */
export const GLOBAL_ASSET_DIRS = ['css'];

/**
 * Vault-relative path of an `asset/...` file: the view's own copy if it exists, else the global folder's.
 * Only works while the global folder is inside the vault.
 * @param assetPath - A path like `asset/fonts/x.ttf`.
 */
export function resolveAssetVaultPath(app: App, settings: MemPalSettings, site: DFile, assetPath: string): string {
  const zotero = zoteroAssetVaultPath(settings, assetPath);
  if (zotero) return zotero;

  const vaultRoot = getVaultRoot(app);
  const viewRel = normalizePath(
    `${settings.viewsRootFolder || 'Views'}/${String(site.fm.slug)}/1-html/${assetPath}`);
  if (fs.existsSync(path.join(vaultRoot, viewRel))) return viewRel;

  const globalRel = path.relative(vaultRoot, getGlobalFolder(app, settings));
  return normalizePath(`${globalRel}/${assetPath.replace(/^asset\//, '')}`);
}

/**
 * Opens the site's file in a new tab, using the original openLinkText
 * if a patched version has been installed on the workspace.
 * @param app - Obsidian App instance.
 * @param d - The View file's DFile.
 */
export async function openMdFile(app: App, d: DFile): Promise<void> {
  const file = d.tFile;
  if (!(file instanceof TFile)) return;
  const workspaceAny = app.workspace as any;
  const original = workspaceAny._mempalOriginalOpenLinkText;
  if (typeof original === 'function') {
    await original.call(app.workspace, file.path, file.path, true);
  } else {
    await app.workspace.openLinkText(file.path, file.path, true);
  }
}

/** Init both the view folder (in the vault) and the output folders (on the server). */
export async function initViewAndOutput(app: App, d: DFile, settings: MemPalSettings): Promise<void> {
  await initViewFolder(app, d, settings);
  await initOutputFolder(app, d, settings);
}

/* Creates <viewsRootFolder>/<slug>/ by copying the global scaffold folder into it.
 * Files that already exist are left untouched.
 */
export async function initViewFolder(app: App, d: DFile, settings: MemPalSettings): Promise<void> {
  const slug = d.fm.slug;
  if (typeof slug !== 'string' || !slug.trim() || /[\\/]|^\.\.?$/.test(slug)) {
    new Notice(`Cannot init ${d.basename}: missing or invalid "slug" in frontmatter.`);
    return;
  }

  const vaultRoot = getVaultRoot(app);
  const source = path.join(getGlobalFolder(app, settings), 'starterView');
  const dest = path.join(vaultRoot, settings.viewsRootFolder || 'Views', slug.trim());

  if (!fs.existsSync(source)) {
    new Notice(`Cannot init ${slug}: starterView folder not found at ${source}`);
    return;
  }

  const existed = fs.existsSync(dest);
  try {
    // force: false keeps files that are already there
    await fs.promises.cp(source, dest, { recursive: true, force: false, errorOnExist: false });
    new Notice(existed ? `Filled in missing files for ${slug}.` : `Created view folder for ${slug}.`);
  } catch (err) {
    console.error(`MemPal: failed to init ${dest}`, err);
    new Notice(`Failed to init ${slug} (see console).`);
  }
}

/** True if any value of the property links to the given target. */
export function hasLink(value: unknown, target: string): boolean {
  const wanted = linkForm(target);
  const values: string[] = [];
  flatten(value, values);
  return values.some((v) => linkForm(v) === wanted);
}

/***********/
/* Misc   **/
/***********/

export function hexIdArray() {
  return Array.from(
    crypto.getRandomValues(new Uint8Array(6)),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('');
}
    
export function registerFolderLinkOpener(plugin: Plugin) {
  plugin.registerDomEvent(
    window,
    'click',
    (evt: MouseEvent) => {
      const target = evt.target as HTMLElement | null;
      let url: string | undefined;
      const re = /\[([^\]]*)\]\(<?(file:\/\/[^)>]+)>?\)/;

      // 1. Normal links in Reading view
      const anchor = target?.closest?.('a[href^="file://"]') as HTMLAnchorElement | null;
      if (anchor) {
        url = anchor.href;
      }

      // 2. Properties and Bases cells
      if (!url) {
        const inner = target?.closest?.('.metadata-link-inner') as HTMLElement | null;
        if (inner) {
          const dataHref = inner.getAttribute('data-href');
          if (dataHref?.startsWith('file://')) {
            url = dataHref;
          } else {
            const rawText = inner
              .closest('.metadata-link')
              ?.querySelector('.metadata-input-longtext')?.textContent;
            url = rawText?.match(re)?.[2];

            if (!url) {
              const key = inner
                .closest('.metadata-property')
                ?.getAttribute('data-property-key');
              const file = plugin.app.workspace.getActiveFile();
              const fm = file
                ? plugin.app.metadataCache.getFileCache(file)?.frontmatter
                : undefined;
              const realKey =
                fm && key
                  ? Object.keys(fm).find((k) => k.toLowerCase() === key.toLowerCase())
                  : undefined;
              const raw = realKey ? fm?.[realKey] : undefined;
              const values: unknown[] = Array.isArray(raw) ? raw : [raw];
              const label = inner.textContent?.trim();
              for (const v of values) {
                const m = typeof v === 'string' ? v.match(re) : null;
                if (m && ((m as any)[1].trim() === label || values.length === 1)) {
                  url = m[2];
                  break;
                }
              }
            }
          }
        }
      }

      if (!url) return;

      let path: string;
      try {
        path = decodeURIComponent(new URL(url).pathname);
      } catch (e) {
        console.error('MemPal bad url', url, e);
        return;
      }

      const req = (window as any).require;
      const fs = req('fs');
      const { shell } = req('electron');

      let isDir = false;
      try {
        isDir = fs.statSync(path).isDirectory();
      } catch (e: any) {
        if (e?.code !== 'ENOENT') return;
        if (/\.[^/\\.]+$/.test(path)) {
          return;
        }
        try {
          fs.mkdirSync(path, { recursive: true });
          isDir = true;
          new Notice(`Created folder ${path}`);
        } catch (err) {
          console.error('MemPal mkdir failed', err);
          new Notice(`Could not create ${path}`);
          return;
        }
      }
      if (!isDir) return;

      evt.preventDefault();
      evt.stopImmediatePropagation();
      shell.openPath(path).then((err: string) => {
        if (err) new Notice(`Could not open ${path}: ${err}`);
      });
    },
    true,
  );
}

/*******************/
/** Jobs          **/
/*******************/

export function openPdfFolder(_app: App, d: DFile): void {
  const folder = String(d.fm.pdfFolder ?? '').trim();
  if (!folder) { new Notice(`${d.basename}: pdfFolder is not set.`); return; }
  openPathInNativeApp(folder);
  new Notice(`Open ${d.basename} PDF folder in System Explorer`);
}

export function openEpubFolder(_app: App, d: DFile): void {
  const folder = String(d.fm.epubFolder ?? '').trim();
  if (!folder) { new Notice(`${d.basename}: epubFolder is not set.`); return; }
  openPathInNativeApp(folder);
  new Notice(`Open ${d.basename} EPUB folder in System Explorer`);
}

/** Opens <pdfFolder|epubFolder>/<slug>.<ext> in the default app. */
function openJobFile(d: DFile, prop: 'pdfFolder' | 'epubFolder', ext: 'pdf' | 'epub'): void {
  const folder = String(d.fm[prop] ?? '').trim();
  const slug = String(d.fm.slug ?? '').trim();
  if (!folder || !slug) { new Notice(`${d.basename}: ${prop} or slug is not set.`); return; }
  openHtmlFileInBrowser(path.join(folder, `${slug}.${ext}`));
  new Notice(`Open ${d.basename} ${ext.toUpperCase()}`);
}


export function openPdfFile(_app: App, d: DFile): void {
  openJobFile(d, 'pdfFolder', 'pdf');
}


export function openEpubFile(_app: App, d: DFile): void {
  openJobFile(d, 'epubFolder', 'epub');
}

/*******************/
/** Site          **/
/*******************/

/* Sets directories to 2775 (setgid, so new files inherit the group) and files to 664,
 * keeping any executable bit as 775. Symlinks are skipped.
 */
async function chmodSiteRecursive(target: string): Promise<void> {
  const stat = await fs.promises.lstat(target);
  if (stat.isSymbolicLink()) return;
  if (stat.isDirectory()) {
    await fs.promises.chmod(target, 0o2775);
    for (const entry of await fs.promises.readdir(target)) {
      await chmodSiteRecursive(path.join(target, entry));
    }
  } else {
    await fs.promises.chmod(target, stat.mode & 0o111 ? 0o775 : 0o664);
  }
}

/** Frontmatter properties that name a view's server-side output folders. */
const OUTPUT_FOLDER_PROPS = ['stagingFolder', 'htmlFolder', 'pdfFolder', 'epubFolder'];

/** Name of the global scaffold folder copied into a view's server root. */
const STARTER_OUTPUT = 'starterOutput';

/* Creates a view's server folders (e.g. /var/www/<slug>/{public_html,public_pdf,public_epub,logs,staging})
 * by copying the global starterOutput scaffold into their shared parent. Works for sites
 * and jobs. Existing files are left untouched.
 */
export async function initOutputFolder(app: App, d: DFile, settings: MemPalSettings): Promise<void> {
  const folders = OUTPUT_FOLDER_PROPS.map((p) => String(d.fm[p] ?? '').trim()).filter(Boolean);
  if (!folders.length || !folders.every((f) => path.isAbsolute(f))) {
    new Notice(`Cannot init ${d.basename}: its output folders must be set as absolute paths.`);
    return;
  }


  const roots = new Set(folders.map((f) => path.resolve(path.dirname(f))));
  const [siteRoot] = [...roots];
  if (roots.size !== 1 || !siteRoot) {
    new Notice(`Cannot init ${d.basename}: its output folders must share the same parent folder.`);
    return;
  }
  if (isUnsafeFolder(siteRoot, getVaultRoot(app))) {
    new Notice(`Cannot init ${d.basename}: refusing unsafe output folder ${siteRoot}`);
    return;
  }


  const source = path.join(getGlobalFolder(app, settings), STARTER_OUTPUT);
  if (!fs.existsSync(source)) {
    new Notice(`Cannot init ${d.basename}: ${STARTER_OUTPUT} folder not found at ${source}`);
    return;
  }


  const existed = fs.existsSync(siteRoot);
  try {
    await fs.promises.cp(source, siteRoot, { recursive: true, force: false, errorOnExist: false });
    // make sure every folder the view names exists even if the scaffold lacks it
    for (const f of folders) await fs.promises.mkdir(f, { recursive: true });
  } catch (err) {
    console.error(`MemPal: failed to create ${siteRoot}`, err);
    new Notice(`Failed to create ${siteRoot} (see console). Check that you can write to ${path.dirname(siteRoot)}.`);
    return;
  }


  // the group change only works if the user belongs to www-data
  try {
    await chgrpRecursive(siteRoot, 'www-data');
    await chmodSiteRecursive(siteRoot);
    new Notice(existed ? `Filled in missing output folders for ${d.basename}.` : `Created output folders for ${d.basename}.`);
  } catch (err) {
    console.error(`MemPal: created ${siteRoot} but could not set group/permissions`, err);
    new Notice(`Created ${siteRoot}, but setting www-data group and permissions failed (see console).`);
  }
}

/**********/
/* Dates **/
/**********/

/** First YYYY-MM-DD found in a frontmatter value such as `[[📅 2026-12-15]]`, or '' if none. */
export function isoDate(value: unknown): string {
  const values: string[] = [];
  flatten(value, values);
  return values.map((v) => /\d{4}-\d{2}-\d{2}/.exec(v)?.[0] ?? '').find(Boolean) ?? '';
}

/**************************/
/* Zotero collection url **/
/**************************/

/** Zotero collection URL from fm.zoteroLink: a bare key, a zotero:// URL, 
 * or a [label](zotero://...) link. */
export function getZoteroCollectionUrl(fm: Record<string, any>): string {
  const raw = String(fm.zoteroLink ?? '').trim();
  if (!raw) return '';
  const linked = /\((zotero:\/\/[^)\s]+)\)/.exec(raw)?.[1];
  if (linked) return linked;
  if (/^zotero:\/\//.test(raw)) return raw;
  return `zotero://select/library/collections/${raw}`;
}

export const ZOTERO_URL = 'asset/zotero';

/** decodeURIComponent that returns the input unchanged if it is malformed. */
export function safeDecode(s: string): string {
  try { return decodeURIComponent(s); } catch { return s; }
}

/** Percent-encodes each segment of a path, keeping the slashes. */
export function encodePath(p: string): string {
  return p.split('/').map(encodeURIComponent).join('/');
}

/** The vault folder holding Zotero storage, from settings (default `Zotero`). */
function zoteroRoot(settings: MemPalSettings): string {
  return normalizePath(settings.zoteroFolder || 'Zotero');
}

/** Maps a vault path inside the Zotero folder to its site URL, or null for other files. */
export function zoteroAssetUrl(settings: MemPalSettings, vaultPath: string): string | null {
  const prefix = `${zoteroRoot(settings)}/`;
  return vaultPath.startsWith(prefix)
    ? `${ZOTERO_URL}/${encodePath(vaultPath.slice(prefix.length))}`
    : null;
}

/** Inverse of zoteroAssetUrl: asset/zotero/KEY/name.jpg -> <zoteroFolder>/KEY/name.jpg, or null. */
export function zoteroAssetVaultPath(settings: MemPalSettings, url: string): string | null {
  const prefix = `${ZOTERO_URL}/`;
  return url.startsWith(prefix)
    ? `${zoteroRoot(settings)}/${safeDecode(url.slice(prefix.length))}`
    : null;
}

/** The link target of a wikilink property value: `[[a.jpg|alt#x]]` -> `a.jpg`, or '' if not a wikilink. */
export function wikilinkTarget(v: unknown): string {
  return /^\s*!?\[\[([^\]|#]+)/.exec(String(v ?? ''))?.[1]?.trim() ?? '';
}

/**
 * Makes dest a second name for src without duplicating the bytes.
 * Tries a hard link first. If the filesystems differ (EXDEV) or the kernel refuses (EPERM),
 * falls back to a symlink and logs it.
 */
export async function linkFile(src: string, dest: string): Promise<void> {
  await fs.promises.mkdir(path.dirname(dest), { recursive: true });
  try {
    await fs.promises.link(src, dest);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== 'EXDEV' && code !== 'EPERM') throw err;
    console.warn(`MemPal: hard link failed (${code}); symlinking ${src}`);
    await fs.promises.symlink(src, dest);
  }
}

/******************/
/* Emojis *********/
/******************/

const EMOJI_RUN = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200D\uFE0F\u20E3]+\s*/gu;

/** Removes each emoji run and the whitespace after it, e.g. "Foo 🎓 Bar" -> "Foo Bar". */
const removeEmoji = (s: string): string => s.replace(EMOJI_RUN, '');

/** removeEmoji, then collapses leftover runs of spaces and trims. */
export function stripEmoji(s: string): string {
  return removeEmoji(s).replace(/\s{2,}/g, ' ').trim();
}

/** Strips emoji from every text node under el, leaving any markup inside it intact. */
export function stripEmojiText(el: Element): void {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    n.textContent = removeEmoji(n.textContent ?? '');
  }
}

/**
 * Display text of a value: for a wikilink, the alias if there is one, else the full basename
 * (folder, .md, #heading, and ^block removed; case kept). Any other string is returned as is.
 * @param s - A raw value such as `[[Folder/Note#Heading|Alias]]`.
 */
export function displayName(s: string): string {
  const m = /\[\[([^\]]*)\]\]/.exec(s);
  if (!m) return s.trim();
  const inner = m[1] ?? '';
  const bar = inner.indexOf('|');
  const alias = bar >= 0 ? inner.slice(bar + 1).trim() : '';
  if (alias) return alias;
  let target = bar >= 0 ? inner.slice(0, bar) : inner;
  target = target.replace(/[#^].*$/, '');
  return target.slice(target.lastIndexOf('/') + 1).replace(/\.md$/i, '').trim();
}

/**************************/
/* Normalize **************/
/**************************/

/**
 * Normalizes a string for comparison: NFC, strips variation selectors and
 * zero-width characters, trims, and lowercases.
 * @param s - Input string.
 * @returns The normalized string.
 */
export function normalize(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[\uFE00-\uFE0F\u200B\uFEFF]/g, '')
    .trim()
    .toLowerCase();
}

/** Normalizes `#abc`, `abc`, `#aabbcc`, or `AABBCC` to `#aabbcc`; returns '' if it isn't a hex color. */
export function normalizeHex(s: string): string {
  const raw = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s.trim())?.[1];
  if (!raw) return '';
  const full = raw.length === 3 ? [...raw].map((c) => c + c).join('') : raw;
  return `#${full.toLowerCase()}`;
}

/**
 * Extracts the normalized link target from a value, stripping brackets,
 * alias, heading, block reference, folder path, and `.md` extension.
 * @param s - A raw value such as `[[Folder/Note#Heading|Alias]]`.
 * @returns The normalized basename-style link target.
 */
export function linkForm(s: string): string {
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
export function flatten(v: unknown, out: string[]): void {
  if (v === null || v === undefined) return;
  if (Array.isArray(v)) {
    for (const item of v) flatten(item, out);
    return;
  }
  if (typeof v === 'object') return;
  const s = String(v).trim();
  if (s) out.push(s);
}

/*********************/
/* Sets **************/
/*********************/

/**
 * Returns the union of several file sets.
 * @param sets - Sets to merge.
 * @returns A new set; inputs are not modified.
 */
export function union(sets: Iterable<Set<TFile>>): Set<TFile> {
  const out = new Set<TFile>();
  for (const s of sets) for (const f of s) out.add(f);
  return out;
}

/**
 * Returns the intersection of several file sets, iterating the smallest first.
 * @param sets - Sets to intersect.
 * @returns A new set; empty if `sets` is empty.
 */
export function intersect(sets: Set<TFile>[]): Set<TFile> {
  const sorted = [...sets].sort((a, b) => a.size - b.size);
  const [smallest, ...rest] = sorted;
  const out = new Set<TFile>();
  if (!smallest) return out;
  for (const f of smallest) {
    if (rest.every(s => s.has(f))) out.add(f);
  }
  return out;
}

/**************************/
/* Site output ************/
/**************************/

export const INDEX_CLASS_TYPE = '🔑 System Project';

/** File extensions rendered as <img> when embedded with ![[...]]. */
export const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'avif', 'bmp'];

/** Class on the leaf's content container; leaf-only CSS is scoped to it. */
export const LEAF_SCOPE_CLASS = 'mempal-leaf-body';

/**
 * Fixes relative url(...) references in a stylesheet so they resolve from a page:
 * with the default base, `../fonts/x.woff2` becomes `asset/fonts/x.woff2`.
 * Absolute, data:, and fragment URLs are kept.
 * @param css - Stylesheet text.
 * @param baseDir - The stylesheet's own folder, relative to the page.
 */
export function absolutizeCssUrls(css: string, baseDir = 'asset/css'): string {
  return css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (m, q: string, u: string) =>
    /^([a-z][a-z0-9+.-]*:|\/|#|%23)/i.test(u) ? m : `url(${q}${path.posix.join(baseDir, u)}${q})`);
}

/**
 * Resolves the site's includeFonts entries to family folders in global/fonts.
 * An entry must exactly equal a folder name (case included); others are warned about and skipped.
 * @param site - The site's DFile.
 */
export function getFontFamilies(app: App, settings: MemPalSettings, site: DFile): string[] {
  const wanted: string[] = [];
  flatten(site.fm.includeFonts, wanted);
  if (!wanted.length) return [];

  const root = path.join(getGlobalFolder(app, settings), 'fonts');
  const folders = fs.existsSync(root)
    ? fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)
    : [];

  return [...new Set(wanted)].filter((name) => {
    if (folders.includes(name)) return true;
    console.warn(`MemPal: includeFonts "${name}" is not a folder in ${root}`);
    return false;
  });
}

/**
 * Prefixes every selector in a stylesheet with a scope class so it cannot leak outside it.
 * `html`, `body`, and `:root` selectors map onto the scope element itself. Rules inside
 * @media and similar blocks are scoped too; @font-face and @keyframes pass through untouched.
 * @param css - Stylesheet text.
 * @param scope - Class name (no dot) of the element the styles are limited to.
 */
export function scopeCss(css: string, scope: string): string {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  const prefix = `.${scope}`;

  const scopeSelector = (sel: string) => {
    const s = sel.trim();
    const root = /^(html|body|:root)(?![\w-])/.exec(s);
    return root ? prefix + s.slice(root[0].length) : `${prefix} ${s}`;
  };

  const walk = (rules: CSSRuleList): string => Array.from(rules).map((rule) => {
    const text = rule.cssText;
    const open = text.indexOf('{');
    if (rule instanceof CSSStyleRule) {
      const selectors = rule.selectorText.split(/,(?![^(]*\))/).map(scopeSelector).join(', ');
      return `${selectors} ${text.slice(open)}`;
    }
    if (rule instanceof CSSConditionRule) {
      return `${text.slice(0, open)}{ ${walk(rule.cssRules)} }`;
    }
    return text;
  }).join('\n');

  return walk(sheet.cssRules);
}

/**
 * Maps each publishable file's vault path to its destination filename (no extension).
 * The site's entryFile becomes `index`; the rest use slug, uniqueId, or citekey.
 * Files with no usable name are left out.
 * @param site - The site's DFile; its entryFile property picks the index page.
 * @param files - Files that publish to the site.
 */
export function getDestMap(site: DFile, files: DFile[]): Map<string, string> {
  const out = new Map<string, string>();
  const entries: string[] = [];
  flatten(site.fm.entryFile, entries);
  const entryName = entries[0] ? linkForm(entries[0]) : '';
  let indexFound = false;

  for (const f of files) {
    let name: string;

    if (entryName && normalize(f.basename) === entryName) {
      name = 'index';
      indexFound = true;
    } else {
      name = String(f.fm.slug || f.fm.uniqueId || f.fm.citekey || '').trim();
    }

    if (!name || /[\\/]|^\.\.?$/.test(name)) {
      console.warn(`MemPal: skipping ${f.path}, no usable slug, uniqueId, or citekey`);
      continue;
    }
    out.set(f.path, name);
  }

  if (!indexFound) {
    console.warn(`MemPal: ${site.basename}: entryFile "${entryName || 'not set'}" does not publish to this site; no index.html`);
  }
  return out;
}

/** Creates the link() template helper: a plain URL in the build, a view-switching anchor in the leaf. */
export function makeLink(mode: 'leaf' | 'build') {
  const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return (label: string, url: string, notePath: string, view: string, title = ''): string => {
    const t = title ? ` title="${attr(title)}"` : '';
    return mode === 'build'
      ? `<a href="${url}"${t}>${label}</a>`
      : `<a href="#" data-path="${notePath}" data-newview="${view}"${t}>${label}</a>`;
  };
}

/** Finds the site's entryFile among the files that publish to it, matched the same way getDestMap picks `index`. */
export function getEntryFile(site: DFile, files: DFile[]): DFile | undefined {
  const entries: string[] = [];
  flatten(site.fm.entryFile, entries);
  const entryName = entries[0] ? linkForm(entries[0]) : '';
  if (!entryName) return undefined;
  return files.find((f) => normalize(f.basename) === entryName);
}

/** Turns heading text into a URL fragment: lowercase, punctuation dropped, spaces to hyphens. */
export function slugifyHeading(text: string): string {
  return normalize(text).replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-');
}

/**
 * Replaces every bare `asset/...` file reference in an HTML string, whether it sits in an
 * attribute, a <style> block, an inline style, or a srcset. References that are already
 * full URLs, or that are built at runtime (`asset/img/${x}`), are left alone.
 * @param html - Rendered HTML.
 * @param toUrl - Maps an `asset/...` path to the URL to use instead.
 */
export function rewriteAssetUrls(html: string, toUrl: (assetPath: string) => string): string {
  return html.replace(/(?<=["'(=\s`])asset\/[^"'()\s<>`$]+\.\w+/g, toUrl);
}

/** Removes Templater/Liquid tags, empty wikilinks, empty parentheses, and empty list markers. */
export function sanitizeTemplateMarkup(raw: string): string {
  let cleaned = raw
    .replace(/<%[\s\S]*?%>/g, "")
    .replace(/{{[\s\S]*?}}/g, "")
    .replace(/{%[\s\S]*?%}/g, "");

  cleaned = cleaned.replace(/\[\[\s*\]\]/g, "");
  cleaned = cleaned.replace(/\(\s*\)/g, "");
  cleaned = cleaned.replace(/^\s*-\s*$/gm, "");
  cleaned = cleaned.replace(/^\s*-\s*"\[\[[\p{Emoji}]?\s*\]\]"\s*$/gmu, "");

  return cleaned;
}

/** [[Page]] -> Page, [[Page|Alias]] -> Alias */
export function stripWikilinks(s: string): string {
  return s.replace(/\[\[([^\]]+)\]\]/g, (_, inside: string) => {
    const i = inside.indexOf("|");
    return i >= 0 ? inside.slice(i + 1) : inside;
  });
}

/** Parses frontmatter lines into an ordered key -> values map. */
export function parseYamlFields(
  yamlLines: string[],
  strip: boolean
): Map<string, string[]> {
  const valueMap = new Map<string, string[]>();
  let currentKey = '';

  for (let i = 0; i < yamlLines.length; i++) {
    const line = yamlLines[i] ?? '';
    const idx = line.indexOf(":");
    const isProp = idx > 0 && /^[A-Za-z0-9_-]+\s*:/.test(line);

    if (isProp) {
      const key = line.slice(0, idx).trim();
      const rawVal = line.slice(idx + 1).trim();
      currentKey = key;
      if (!valueMap.has(key)) valueMap.set(key, []);

      if (/^\|[>\-+]?$/i.test(rawVal)) {
        while (i + 1 < yamlLines.length && /^\s/.test(yamlLines[i + 1] ?? '')) i++;
        continue;
      }

      if (rawVal) {
        const val = strip ? stripWikilinks(rawVal) : rawVal;
        valueMap.get(key)?.push(val);
      }
      continue;
    }

    if (currentKey && /^\s*-\s/.test(line)) {
      const item = line.replace(/^\s*-\s*/, '').trim();
      if (item) valueMap.get(currentKey)?.push(strip ? stripWikilinks(item) : item);
      continue;
    }

    currentKey = '';
  }

  return valueMap;
}
/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import * as fs from 'fs';
import * as os from 'os';
import { spawn } from 'child_process';

import { App, FileSystemAdapter, normalizePath, Notice, TFile } from "obsidian";
import { DFile, MemPalSettings } from "./types.js";

/** Placeholder: open a resource url in the default browser. */
export function openUrlInBrowser(_app: App, d: DFile): void {
  new Notice(`Open a given url in browser (not!)`);
}

/**
 * Opens a path in the OS file manager.
 * Creates the directory first if it does not exist.
 *
 * Spawns the platform opener detached rather than using Electron's
 * `shell.openPath`, which on Linux awaits the launched process's exit —
 * if the file manager doesn't hand off to an existing daemon and stays
 * attached in the foreground, that await hangs until the window is closed.
 * @param path - Absolute filesystem path to open.
 */
export async function openPathInNativeApp(path: string) {
  if (!fs.existsSync(path)) {
    fs.mkdirSync(path, { recursive: true });
  }

  const opener = os.platform() === 'darwin' ? 'open'
    : os.platform() === 'win32' ? 'explorer'
    : 'xdg-open';

  spawn(opener, [path], { detached: true, stdio: 'ignore' }).unref();
}

/**************************/
/* Files / Folder *********/
/**************************/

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
  (app as any).setting.close();
}

/**
 * Open the folder in the system explorere
 */
export async function openFolder(app: App, d: DFile, settings: MemPalSettings): Promise<void> {
  const vaultRoot = (app.vault.adapter as FileSystemAdapter).getBasePath();
  const folderPath = `${vaultRoot}/${settings.viewsRootFolder}/${d.fm.slug}`;
  await openPathInNativeApp(folderPath);
}

/**
 * Creates /<viewsRootFolder>/<slug>/ with its 1-html, 2-pdf and 3-epub subfolders.
 * Folders that already exist are left untouched.
 */
export async function initViewFolder(app: App, d: DFile, settings: MemPalSettings): Promise<void> {
  const VIEW_SUBFOLDERS = ['1-html', '2-pdf', '3-epub'] as const;

  const slug = d.fm.slug;
  if (typeof slug !== 'string' || !slug.trim() || /[\\/]|^\.\.?$/.test(slug)) {
    new Notice(`Cannot init ${d.basename}: missing or invalid "slug" in frontmatter.`);
    return;
  }

  const base = normalizePath(`${settings.viewsRootFolder || 'Views'}/${slug.trim()}`);
  const paths = VIEW_SUBFOLDERS.map(s => `${base}/${s}`);
  const created: string[] = [];
  const failed: string[] = [];

  for (const path of paths) {
    try {
      if (!(await app.vault.adapter.exists(path))) {
        await app.vault.adapter.mkdir(path);
        created.push(path);
      }
    } catch (err) {
      console.error(`MemPal: failed to create ${path}`, err);
      failed.push(path);
    }
  }

  new Notice(
    failed.length
      ? `Failed to create: ${failed.join(', ')} (see console)`
      : created.length
        ? `Created ${created.length} folder(s) for ${slug}.`
        : `View folder for ${slug} already exists.`
  );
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



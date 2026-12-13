/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import { App, Notice, TFile } from "obsidian";
import { DFile } from "./types.js";

/** Placeholder: open a resource url in the default browser. */
export function openUrlInBrowser(_app: App, d: DFile): void {
  new Notice(`Open a given url in browser (not!)`);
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
export async function openFolder(app: App, d: DFile): Promise<void> {
  new Notice(`Open a folder in the system explorer (not!)`);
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



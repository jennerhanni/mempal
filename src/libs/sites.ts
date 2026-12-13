/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 */

import ejs from 'ejs';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { App, FileSystemAdapter, Notice } from 'obsidian';
import type { DFile, MemPalSettings } from './types.js';
import { resolveQuery } from './queries.js';
import { getDFilesFromQuery } from './search.js';

const INDEX_CLASS_TYPE = '🔑 System Project';

/** Normalize a string for comparison: NFC, no variation selectors, lowercase. */
function norm(s: string): string {
  return s.normalize('NFC').replace(/[\uFE00-\uFE0F]/g, '').trim().toLowerCase();
}

/** Reduce "[[Target#Heading|Alias]]" or plain text to a normalized target. */
function linkTarget(v: unknown): string {
  const s = String(v ?? '').trim();
  const m = s.match(/^\[\[([^\]|#]+)/);
  return norm(m ? (m[1] ?? '') : s);
}

/** True if any value of the property links to the given target. */
function hasLink(value: unknown, target: string): boolean {
  const wanted = norm(target);
  const values = Array.isArray(value) ? value : [value];
  return values.some((v) => linkTarget(v) === wanted);
}

/** Build the site by running all publishTo files through layout.ejs into the staging folder. */
export async function buildSite(app: App, d: DFile, settings: MemPalSettings): Promise<void> {
  new Notice(`Build site for ${d.basename} (${d.fm.slug}) to staging (developing!)`);

  // 0. vars
  const stagingFolder = String(d.fm.stagingFolder ?? '').trim();
  const globalFolder = String(settings.globalTemplateFolder ?? '').trim();
  if (!stagingFolder || !globalFolder) {
    new Notice('Build aborted: stagingFolder or globalTemplateFolder is not set.');
    return;
  }

  const vaultRoot = (app.vault.adapter as FileSystemAdapter).getBasePath();
  const layoutPath = path.join(
    path.isAbsolute(globalFolder) ? globalFolder : path.join(vaultRoot, globalFolder),
    'layout.ejs',
  );
  if (!fs.existsSync(layoutPath)) {
    new Notice(`Build aborted: layout not found at ${layoutPath}`);
    return;
  }

  // 1. collect files
  const q = resolveQuery('property-match', {
    property: 'publishTo', op: 'contains', value: d.basename,
  });
  const files = getDFilesFromQuery(q!);
  if (files.length === 0) {
    new Notice(`No files publish to ${d.basename}; staging left untouched.`);
    return;
  }

  // 2. empty the staging folder (contents only), with safety guards
  const resolvedStaging = path.resolve(stagingFolder);
  const resolvedVault = path.resolve(vaultRoot);
  const unsafe =
    resolvedStaging === path.parse(resolvedStaging).root ||
    resolvedStaging === resolvedVault ||
    resolvedVault.startsWith(resolvedStaging + path.sep) ||
    resolvedStaging === os.homedir() ||
    resolvedStaging.split(path.sep).filter(Boolean).length < 3;
  if (unsafe) {
    new Notice(`Build aborted: refusing to empty unsafe staging folder ${resolvedStaging}`);
    return;
  }

  await fs.promises.mkdir(resolvedStaging, { recursive: true });
  for (const entry of await fs.promises.readdir(resolvedStaging)) {
    await fs.promises.rm(path.join(resolvedStaging, entry), { recursive: true, force: true });
  }

  // 3. render each file through layout.ejs
  let written = 0;
  let indexWritten = false;
  const failed: string[] = [];

  for (const f of files) {
    const wantsIndex = hasLink(f.fm.classType, INDEX_CLASS_TYPE);
    let destFilename: string;

    if (wantsIndex && !indexWritten) {
      destFilename = 'index';
    } else {
      if (wantsIndex) {
        console.warn(`MemPal: more than one ${INDEX_CLASS_TYPE} publishes to ${d.basename}; ${f.path} will not be index.html`);
      }
      destFilename = String(f.fm.slug || f.fm.uniqueId || '').trim();
    }

    if (!destFilename || /[\\/]|^\.\.?$/.test(destFilename)) {
      console.warn(`MemPal: skipping ${f.path}, no usable slug/uniqueId`);
      failed.push(f.path);
      continue;
    }

    try {
      const html = await ejs.renderFile(layoutPath, {
        site: d,
        page: f,
        fm: f.fm,
        body: f.body,
        files,
      });
      await fs.promises.writeFile(
        path.join(resolvedStaging, `${destFilename}.html`), html, 'utf8');
      written++;
      if (destFilename === 'index') indexWritten = true;
    } catch (err) {
      console.error(`MemPal: failed to render ${f.path}`, err);
      failed.push(f.path);
    }
  }

  new Notice(
    `Built ${written} page(s) to ${resolvedStaging}` +
    (failed.length ? `; ${failed.length} failed (see console)` : ''),
  );
}
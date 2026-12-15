/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import ejs from 'ejs';
import fs from 'fs';
import path from 'path';

import { App, Notice } from 'obsidian';
import type { DFile, MemPalSettings } from './types.js';
import { buildRenderData, getSiteFiles, makeHelpers } from './render.js';
import { getViewPaths } from './utils.js';

import { 
  emptyFolder, 
  hasLink, 
  isUnsafeFolder, 
  getVaultRoot, 
  resolveLayoutPath 
} from './utils.js';

const INDEX_CLASS_TYPE = '🔑 System Project';

/** Build the site by running all publishTo files through layout.ejs into the staging folder. */
export async function buildSite(app: App, d: DFile, settings: MemPalSettings): Promise<void> {
  // 0. vars
  const stagingFolder = String(d.fm.stagingFolder ?? '').trim();
  if (!stagingFolder) {
    new Notice('Build aborted: stagingFolder is not set.');
    return;
  }

  const vaultRoot = getVaultRoot(app);
  const layout = resolveLayoutPath(app, settings);
  if (layout.error !== null) {
    new Notice(`Build aborted: ${layout.error}`);
    return;
  }

  // 1. collect files
  const files = getSiteFiles(d);
  if (files.length === 0) {
    new Notice(`No files publish to ${d.basename}; staging left untouched.`);
    return;
  }

  // 2. empty the staging folder (contents only), with safety guards
  const resolvedStaging = path.resolve(stagingFolder);
  if (isUnsafeFolder(resolvedStaging, vaultRoot)) {
    new Notice(`Build aborted: refusing to empty unsafe staging folder ${resolvedStaging}`);
    return;
  }
  await emptyFolder(resolvedStaging);

  // 3. copy the view's assets into staging, so asset/... URLs resolve
  const { asset } = getViewPaths(app, settings, d);
  const destAsset = path.join(resolvedStaging, 'asset');
  if (fs.existsSync(asset)) {
    try {
      await fs.promises.cp(asset, destAsset, { recursive: true });
    } catch (err) {
      console.error('MemPal: failed to copy assets', err);
      new Notice('Build warning: assets failed to copy (see console).');
    }
  } else {
    console.warn(`MemPal: no asset folder at ${asset}`);
  }

  // 4. create the helpers
  const helpers = makeHelpers(app, settings, d);

  // 5. render each file through layout.ejs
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
      destFilename = String(f.fm.slug || f.fm.uniqueId || f.fm.citekey || '').trim();
    }

    if (!destFilename || /[\\/]|^\.\.?$/.test(destFilename)) {
      console.warn(`MemPal: skipping ${f.path}, no usable slug, uniqueId, or citekey`);
      failed.push(f.path);
      continue;
    }

    try {
      const html = await ejs.renderFile(
        layout.layoutPath,
        buildRenderData(app, settings, d, f, files, helpers),
      );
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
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

import { App, Component, getFrontMatterInfo, Notice, TFile } from 'obsidian';
import type { DFile, MemPalSettings } from './types.js';
import { buildRenderData, getSiteFiles, makeHelpers, makeMarkdown } from './render.js';

import { 
  emptyFolder, 
  getDestMap, 
  getGlobalFolder,
  getViewPaths,
  GLOBAL_ASSET_DIRS,
  isUnsafeFolder, 
  getVaultRoot, 
  resolveLayoutPath 
} from './utils.js';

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

  // 3b. global assets (css, fonts) are linked as asset/..., so copy them in; the view's own files win
  for (const dir of GLOBAL_ASSET_DIRS) {
    const src = path.join(getGlobalFolder(app, settings), dir);
    if (!fs.existsSync(src)) continue;
    await fs.promises.cp(src, path.join(destAsset, dir), { recursive: true, force: false, errorOnExist: false });
  }

  // 4. create the helpers, and map every file to its destination name
  const helpers = makeHelpers(app, settings, d);
  const destMap = getDestMap(d, files);
  if (d.tFile) d.body = await app.vault.cachedRead(d.tFile);
  const comp = new Component();
  comp.load();
  if (![...destMap.values()].includes('index')) {
    new Notice(`${d.basename}: entryFile is missing or not published to this site; no index.html.`);
  }

  // 5. copy a body image into staging/asset/img
  // unless the view's assets already have it).
  async function copyImage(f: TFile): Promise<string> {
    const rel = `asset/img/${f.name}`;
    const dest = path.join(resolvedStaging, rel);
    if (!fs.existsSync(dest)) {
      await fs.promises.mkdir(path.dirname(dest), { recursive: true });
      await fs.promises.copyFile(path.join(vaultRoot, f.path), dest);
    }
    return rel;
  }

  // 6. render each file through layout.ejs
  let written = 0;
  const failed: string[] = [];


  for (const f of files) {
    if (!f.tFile) continue;


    const raw = await app.vault.cachedRead(f.tFile);
    const info = getFrontMatterInfo(raw);
    f.body = raw.slice(info.contentStart);


    const destFilename = destMap.get(f.path);
    if (!destFilename) {
      failed.push(f.path);
      continue;
    }


    try {
      const md = makeMarkdown({
        app, component: comp, mode: 'build', page: f, destMap, imageUrl: copyImage,
      });
      const html = await ejs.renderFile(
        layout.layoutPath,
        buildRenderData(app, settings, d, f, files, destMap, md, 'build', helpers),
        { async: true },
      );
      await fs.promises.writeFile(
        path.join(resolvedStaging, `${destFilename}.html`), html, 'utf8');
      written++;
    } catch (err) {
      console.error(`MemPal: failed to render ${f.path}`, err);
      failed.push(f.path);
    }
  }
  comp.unload();

  new Notice(
    `Built ${written} page(s) to ${resolvedStaging}` +
    (failed.length ? `; ${failed.length} failed (see console)` : ''),
  );
}
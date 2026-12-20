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
import { 
  buildRenderData, 
  getSiteFiles, 
  loadBody,
  makeBuildMediaUrl, 
  makeHelpers, 
  makeMarkdown, 
} from './render.js';

import { 
  emptyFolder, 
  getDestMap, 
  getEntryFile,
  getFontFamilies,
  getGlobalFolder,
  getVaultRoot, 
  getViewPaths,
  initSiteFolder,
  GLOBAL_ASSET_DIRS,
  isUnsafeFolder, 
  linkFile,
  resolveLayoutPath,
  safeDecode, 
  zoteroAssetVaultPath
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

  // 2b. create the site's server folders from starterSite if they don't exist yet
  const publicFolder = String(d.fm.publicFolder ?? '').trim();
  if (!fs.existsSync(resolvedStaging) || (publicFolder && !fs.existsSync(publicFolder))) {
    await initSiteFolder(app, d, settings);
    if (!fs.existsSync(resolvedStaging)) {
      new Notice(`Build aborted: could not create site folders for ${d.basename}.`);
      return;
    }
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

  // 3b. global css is linked as asset/css/..., and each includeFonts family folder is copied whole
  const families = getFontFamilies(app, settings, d);
  const globalFolder = getGlobalFolder(app, settings);

  for (const dir of GLOBAL_ASSET_DIRS) {
    const src = path.join(globalFolder, dir);
    if (!fs.existsSync(src)) continue;
    await fs.promises.cp(src, path.join(destAsset, dir), { recursive: true, force: false, errorOnExist: false });
  }

  for (const family of families) {
    await fs.promises.cp(
      path.join(globalFolder, 'fonts', family), path.join(destAsset, 'fonts', family),
      { recursive: true, force: false, errorOnExist: false });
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

  // 5. small tools used while rendering
  // 5a. media files (embeds, helpers.media, literal asset/zotero URLs): url -> vault path, linked after rendering
  const registry = new Map<string, string>();
  const mediaUrl = makeBuildMediaUrl(settings, registry);

  // 5b. Records every fonts/<Family>/ folder a page or stylesheet refers to. 
  const usedFonts = new Set<string>();
  const scanFonts = (text: string) => {
    for (const m of text.matchAll(/fonts\/([^/"')\s]+)\//g)) {
      if (m[1]) usedFonts.add(m[1]);
    }
  };

  // 5c. Registers every literal asset/zotero/... URL a page or stylesheet contains.
  const scanZotero = (text: string) => {
    for (const m of text.matchAll(/asset\/zotero\/[^"')\s?#]+/g)) {
      const vaultPath = zoteroAssetVaultPath(settings, m[0]);
      if (vaultPath && !registry.has(m[0])) registry.set(m[0], vaultPath);
    }
  };

  // 6. render each file through layout.ejs
  let written = 0;
  const failed: string[] = [];

  const entry = getEntryFile(d, files);
  if (entry) await loadBody(app, entry);

  for (const f of files) {
    if (!f.tFile) continue;

    await loadBody(app, f);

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
        app, component: comp, mode: 'build', page: f, destMap, imageUrl: mediaUrl, stripEmojis: settings.stripEmojis
      });
      const html = await ejs.renderFile(
        layout.layoutPath,
        buildRenderData(app, settings, d, f, files, destMap, md, 'build', mediaUrl, helpers),
        { async: true },
      );
      scanFonts(html);
      scanZotero(html);
      await fs.promises.writeFile(
        path.join(resolvedStaging, `${destFilename}.html`), html, 'utf8');
      written++;
    } catch (err) {
      console.error(`MemPal: failed to render ${f.path}`, err);
      failed.push(f.path);
    }
  }
  comp.unload();

  // 7. warn about fonts the pages or css use that were not copied into staging
  const cssDir = path.join(destAsset, 'css');
  if (fs.existsSync(cssDir)) {
    for (const n of fs.readdirSync(cssDir).filter((f) => f.endsWith('.css'))) {
      const css = fs.readFileSync(path.join(cssDir, n), 'utf8');
      scanFonts(css);
      scanZotero(css);
    }
  }
  const missingFonts = [...usedFonts].filter((f) => !fs.existsSync(path.join(destAsset, 'fonts', f)));
  if (missingFonts.length) {
    console.warn(`MemPal: fonts referenced but not copied: ${missingFonts.join(', ')}`);
    new Notice(`Build warning: fonts used but not in includeFonts: ${missingFonts.join(', ')}`);
  }

  // 8. link every registered media file into staging (the view's own copy wins)
  const missingMedia: string[] = [];
  for (const [url, vaultPath] of registry) {
    const dest = path.resolve(resolvedStaging, safeDecode(url));
    const src = path.resolve(vaultRoot, vaultPath);
    if (!dest.startsWith(resolvedStaging + path.sep) || !src.startsWith(vaultRoot + path.sep)) {
      console.warn(`MemPal: skipping unsafe media path ${url}`);
      continue;
    }
    if (fs.existsSync(dest)) continue;
    if (!fs.existsSync(src)) { missingMedia.push(vaultPath); continue; }
    try {
      await linkFile(await fs.promises.realpath(src), dest);
    } catch (err) {
      console.error(`MemPal: failed to link ${vaultPath}`, err);
      missingMedia.push(vaultPath);
    }
  }
  if (missingMedia.length) {
    console.warn(`MemPal: media not linked: ${missingMedia.join(', ')}`);
    new Notice(`Build warning: ${missingMedia.length} media file(s) not linked (see console).`);
  }

  new Notice(
    `Built ${written} page(s) to ${resolvedStaging}` +
    (failed.length ? `; ${failed.length} failed (see console)` : ''),
  );
}

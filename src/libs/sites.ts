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

import { App, Component, Notice } from 'obsidian';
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
  getVaultRoot,
  initOutputFolder,
  isUnsafeFolder,
  resolveLayoutPath
} from './utils.js';

import { 
  copyViewAssets, 
  linkMedia, 
  makeAssetScanner, 
  warnMissingFonts 
} from './build-common.js';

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

  // 2b. create the site's server folders from starterOutput if they don't exist yet
  const htmlFolder = String(d.fm.htmlFolder ?? '').trim();
  if (!fs.existsSync(resolvedStaging) || (htmlFolder && !fs.existsSync(htmlFolder))) {
    await initOutputFolder(app, d, settings);
    if (!fs.existsSync(resolvedStaging)) {
      new Notice(`Build aborted: could not create site folders for ${d.basename}.`);
      return;
    }
  }

  await emptyFolder(resolvedStaging);

  // 3. copy the view's assets, global css and fonts into staging, so asset/... URLs resolve
  const destAsset = await copyViewAssets(app, settings, d, resolvedStaging);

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

  // 5b. records the fonts and Zotero files that pages and stylesheets refer to
  const scanner = makeAssetScanner(settings, registry);

  // 6. render each file through layout.ejs
  let written = 0;
  const failed: string[] = [];

  const entry = getEntryFile(d, files);
  if (entry) await loadBody(app, entry);

  for (const f of files) {
    if (!f.tFile) continue;

    await loadBody(app, f);

    const destFilename = destMap.get(f.path);
    if (!destFilename) {
      failed.push(f.path);
      continue;
    }

    try {
      const md = makeMarkdown({
        app, component: comp, mode: 'build', page: f, destMap, imageUrl: mediaUrl,
        stripEmojis: settings.stripEmojis, settings,
      });
      const html = await ejs.renderFile(
        layout.layoutPath,
        buildRenderData(app, settings, d, f, files, destMap, md, 'build', mediaUrl, helpers),
        { async: true },
      );
      scanner.scanFonts(html);
      scanner.scanZotero(html);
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
  warnMissingFonts(destAsset, scanner);

  // 8. link every registered media file into staging
  await linkMedia(app, registry, resolvedStaging);

  new Notice(
    `Built ${written} page(s) to ${resolvedStaging}` +
    (failed.length ? `; ${failed.length} failed (see console)` : ''),
  );
}

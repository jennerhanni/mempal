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
import { copyViewAssets, linkMedia, makeAssetScanner, warnMissingFonts } from './build-common.js';
import { printHtmlToPdf } from './pdf.js';
import {
  buildRenderData,
  getJobDestMap,
  getJobFiles,
  makeBuildMediaUrl,
  makeHelpers,
  makeMarkdown,
} from './render.js';
import {
  chgrpRecursive,
  emptyFolder,
  getVaultRoot,
  initOutputFolder,
  isUnsafeFolder,
  resolveLayoutPath,
} from './utils.js';

/**
 * Builds a job: runs its `contains` files through publish.ejs into the staging folder,
 * prints the result, copies only the finished file to the destination folder, then clears staging.
 * On failure staging is left as it is, so the HTML can be inspected; the next build clears it first.
 */
export async function buildJob(
  app: App, d: DFile, settings: MemPalSettings, format: 'pdf' | 'epub',
): Promise<void> {
  if (format === 'epub') {
    new Notice('EPUB build is not implemented yet.');
    return;
  }

  // 0. vars and guards
  const slug = String(d.fm.slug ?? '').trim();
  const stagingFolder = String(d.fm.stagingFolder ?? '').trim();
  const destFolder = String(d.fm.pdfFolder ?? '').trim();
  if (!slug || /[\\/]|^\.\.?$/.test(slug)) {
    new Notice(`Build aborted: ${d.basename} has a missing or invalid slug.`);
    return;
  }
  if (!stagingFolder || !destFolder) {
    new Notice('Build aborted: stagingFolder or pdfFolder is not set.');
    return;
  }

  const vaultRoot = getVaultRoot(app);
  const staging = path.resolve(stagingFolder);
  const dest = path.resolve(destFolder);
  if (isUnsafeFolder(staging, vaultRoot)) {
    new Notice(`Build aborted: refusing to empty unsafe staging folder ${staging}`);
    return;
  }
  if (staging === dest || dest.startsWith(staging + path.sep) || staging.startsWith(dest + path.sep)) {
    new Notice('Build aborted: staging and pdf folders must not overlap.');
    return;
  }

  const layout = resolveLayoutPath(app, settings, 'publish.ejs');
  if (layout.error !== null) {
    new Notice(`Build aborted: ${layout.error}`);
    return;
  }

  // 1. collect the chapters, in print order
  const files = await getJobFiles(app, d);
  if (files.length === 0) {
    new Notice(`${d.basename}: "contains" has no files; nothing to build.`);
    return;
  }

  // 2. create the output folders from starterOutput if they don't exist yet
  if (!fs.existsSync(staging) || !fs.existsSync(dest)) {
    await initOutputFolder(app, d, settings);
    if (!fs.existsSync(staging) || !fs.existsSync(dest)) {
      new Notice(`Build aborted: could not create output folders for ${d.basename}.`);
      return;
    }
  }

  const comp = new Component();
  comp.load();
  try {
    // 3. clear staging, then copy assets, global css and fonts into it
    await emptyFolder(staging);
    const destAsset = await copyViewAssets(app, settings, d, staging);

    // 4. render the whole book through publish.ejs as one combined document
    const helpers = makeHelpers(app, settings, d);
    const destMap = getJobDestMap(files);
    const registry = new Map<string, string>();
    const mediaUrl = makeBuildMediaUrl(settings, registry);
    const scanner = makeAssetScanner(settings, registry);

    const md = makeMarkdown({
      app, component: comp, mode: 'build', page: d, destMap,
      imageUrl: mediaUrl, stripEmojis: settings.stripEmojis, combined: true,
    });
    const data = {
      ...buildRenderData(app, settings, d, d, files, destMap, md, 'build', mediaUrl, helpers, true),
      format,
    };
    const html = await ejs.renderFile(layout.layoutPath, data, { async: true });
    scanner.scanFonts(html);
    scanner.scanZotero(html);

    const htmlPath = path.join(staging, `${slug}.html`);
    await fs.promises.writeFile(htmlPath, html, 'utf8');
    warnMissingFonts(destAsset, scanner);
    await linkMedia(app, registry, staging);

    // 5. print to PDF inside staging
    const pdfPath = path.join(staging, `${slug}.pdf`);
    await fs.promises.writeFile(pdfPath, Buffer.from(await printHtmlToPdf(htmlPath)));

    // 6. copy only the finished file to the destination, then clear staging
    const finalPath = path.join(dest, `${slug}.pdf`);
    await fs.promises.copyFile(pdfPath, finalPath);
    try {
      await chgrpRecursive(finalPath, 'www-data');
    } catch (err) {
      console.warn(`MemPal: could not set group on ${finalPath}`, err);
    }
    await emptyFolder(staging);

    new Notice(`Built ${slug}.pdf (${files.length} file(s)) to ${dest}`);
  } catch (err) {
    console.error(`MemPal: job build failed for ${d.path}`, err);
    new Notice(`Build failed for ${d.basename} (see console). Staging was left as is.`);
  } finally {
    comp.unload();
  }
}
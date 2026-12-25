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
import { splitSections, writeEpub, xhtmlError } from './epub.js';
import { printHtmlToPdf } from './pdf.js';
import { loadBody } from './render.js';
import { slugifyHeading, stripEmoji } from './utils.js';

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
  isoDate,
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
  opts: { files?: DFile[]; outBase?: string } = {},
): Promise<void> {
  // 0. vars and guards
  const slug = String(d.fm.slug ?? '').trim();
  const stagingFolder = String(d.fm.stagingFolder ?? '').trim();
  const destProp = format === 'pdf' ? 'pdfFolder' : 'epubFolder';
  const destFolder = String(d.fm[destProp] ?? '').trim();
  if (!slug || /[\\/]|^\.\.?$/.test(slug)) {
    new Notice(`Build aborted: ${d.basename} has a missing or invalid slug.`);
    return;
  }
  if (!stagingFolder || !destFolder) {
    new Notice(`Build aborted: stagingFolder or ${destProp} is not set.`);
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
    new Notice(`Build aborted: staging and ${destProp} must not overlap.`);
    return;
  }

  const layout = resolveLayoutPath(app, settings, 'publish.ejs');
  if (layout.error !== null) {
    new Notice(`Build aborted: ${layout.error}`);
    return;
  }

  // 1. collect the chapters, in print order
  const files = opts.files ?? await getJobFiles(app, d);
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
      imageUrl: mediaUrl, stripEmojis: settings.stripEmojis, settings, combined: true,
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

    // 5. make the finished file inside staging
    const outName = `${opts.outBase ?? slug}.${format}`;
    const outPath = path.join(staging, outName);

    if (format === 'pdf') {
      await fs.promises.writeFile(outPath, Buffer.from(await printHtmlToPdf(htmlPath)));
    } else {
      const sections = splitSections(html, String(d.fm.title ?? d.basename));
      for (const s of sections) {
        const err = xhtmlError(s.xhtml);
        if (err) throw new Error(`${s.fileName} ("${s.title}") is not valid XHTML: ${err}`);
      }
      const cover = data.helpers.media(d.fm.cover);
      await writeEpub(staging, outPath, {
        title: String(d.fm.title ?? d.basename),
        author: String(d.fm.author ?? ''),
        language: String(d.fm.language ?? 'en'),
        publisher: d.fm.publisher ? String(d.fm.publisher) : undefined,
        date: d.fm.date ? isoDate(d.fm.date) : undefined,
        coverHref: typeof cover === 'string' && cover ? decodeURI(cover) : undefined,
      }, sections);
    }

    // 6. copy only the finished file to the destination, then clear staging
    const finalPath = path.join(dest, outName);
    await fs.promises.copyFile(outPath, finalPath);
    try {
      await chgrpRecursive(finalPath, 'www-data');
    } catch (err) {
      console.warn(`MemPal: could not set group on ${finalPath}`, err);
    }
    await emptyFolder(staging);

    new Notice(`Built ${outName} (${files.length} file(s)) to ${dest}`);
  } catch (err) {
    console.error(`MemPal: job build failed for ${d.path}`, err);
    new Notice(`Build failed for ${d.basename} (see console). Staging was left as is.`);
  } finally {
    comp.unload();
  }
}

/** Exports one note as a PDF or EPUB through a job's templates and folders: <job slug>-<page slug>.<format>. */
export async function buildPage(
  app: App, page: DFile, job: DFile, settings: MemPalSettings, format: 'pdf' | 'epub',
): Promise<void> {
  await loadBody(app, page);
  const pageSlug = slugifyHeading(stripEmoji(page.basename)) || 'page';
  const jobSlug = String(job.fm.slug ?? '').trim();
  await buildJob(app, job, settings, format, { files: [page], outBase: `${jobSlug}-${pageSlug}` });
}
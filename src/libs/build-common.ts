/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/


import fs from 'fs';
import path from 'path';


import { App, Notice } from 'obsidian';
import type { DFile, MemPalSettings } from './types.js';
import {
  getFontFamilies,
  getGlobalFolder,
  getVaultRoot,
  getViewPaths,
  GLOBAL_ASSET_DIRS,
  linkFile,
  safeDecode,
  zoteroAssetVaultPath,
} from './utils.js';


/**
 * Copies the view's assets, the global css, and each includeFonts family folder into destRoot/asset,
 * so asset/... URLs resolve from pages written to destRoot.
 * @returns The destination asset folder.
 */
export async function copyViewAssets(
  app: App, settings: MemPalSettings, d: DFile, destRoot: string,
): Promise<string> {
  const { asset } = getViewPaths(app, settings, d);
  const destAsset = path.join(destRoot, 'asset');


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


  return destAsset;
}


/** Records the fonts and Zotero files that pages and stylesheets refer to. */
export interface AssetScanner {
  usedFonts: Set<string>;
  scanFonts(text: string): void;
  scanZotero(text: string): void;
}


/**
 * Creates a scanner. scanZotero adds every literal asset/zotero/... URL it finds to the media registry.
 * @param registry - The build's media registry (url -> vault path).
 */
export function makeAssetScanner(settings: MemPalSettings, registry: Map<string, string>): AssetScanner {
  const usedFonts = new Set<string>();
  return {
    usedFonts,
    scanFonts(text: string) {
      for (const m of text.matchAll(/fonts\/([^/"')\s]+)\//g)) {
        if (m[1]) usedFonts.add(m[1]);
      }
    },
    scanZotero(text: string) {
      for (const m of text.matchAll(/asset\/zotero\/[^"')\s?#]+/g)) {
        const vaultPath = zoteroAssetVaultPath(settings, m[0]);
        if (vaultPath && !registry.has(m[0])) registry.set(m[0], vaultPath);
      }
    },
  };
}


/** Scans the copied stylesheets too, then warns about fonts that are used but were not copied. */
export function warnMissingFonts(destAsset: string, scanner: AssetScanner): void {
  const cssDir = path.join(destAsset, 'css');
  if (fs.existsSync(cssDir)) {
    for (const n of fs.readdirSync(cssDir).filter((f) => f.endsWith('.css'))) {
      const css = fs.readFileSync(path.join(cssDir, n), 'utf8');
      scanner.scanFonts(css);
      scanner.scanZotero(css);
    }
  }
  const missing = [...scanner.usedFonts].filter((f) => !fs.existsSync(path.join(destAsset, 'fonts', f)));
  if (missing.length) {
    console.warn(`MemPal: fonts referenced but not copied: ${missing.join(', ')}`);
    new Notice(`Build warning: fonts used but not in includeFonts: ${missing.join(', ')}`);
  }
}


/** Links every registered media file into destRoot (the view's own copy wins). */
export async function linkMedia(app: App, registry: Map<string, string>, destRoot: string): Promise<void> {
  const vaultRoot = getVaultRoot(app);
  const missing: string[] = [];
  for (const [url, vaultPath] of registry) {
    const dest = path.resolve(destRoot, safeDecode(url));
    const src = path.resolve(vaultRoot, vaultPath);
    if (!dest.startsWith(destRoot + path.sep) || !src.startsWith(vaultRoot + path.sep)) {
      console.warn(`MemPal: skipping unsafe media path ${url}`);
      continue;
    }
    if (fs.existsSync(dest)) continue;
    if (!fs.existsSync(src)) { missing.push(vaultPath); continue; }
    try {
      await linkFile(await fs.promises.realpath(src), dest);
    } catch (err) {
      console.error(`MemPal: failed to link ${vaultPath}`, err);
      missing.push(vaultPath);
    }
  }
  if (missing.length) {
    console.warn(`MemPal: media not linked: ${missing.join(', ')}`);
    new Notice(`Build warning: ${missing.length} media file(s) not linked (see console).`);
  }
}
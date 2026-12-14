/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/
          
import ejs from 'ejs';

import { ItemView, TFile, WorkspaceLeaf } from 'obsidian';
import { DFile } from '../libs/types.js';
import { resolveLayoutPath } from '../libs/utils.js';

import MemPal from "../main.js";

/** Identifier for the MemPal HTML leaf view type. */
export const LEAF_TYPE_HTML = "mempal-html-leaf" as const;

/**
 * An Obsidian leaf that renders vault notes as EJS-templated HTML.
 * Maintains navigation history and view/file contexts,
 * and serves rendered content to the embedded HTTP intranet server.
 */
export class MemPalHtmlLeaf extends ItemView {

  plugin: MemPal;
  serverDisplayName?: string;

  constructor(leaf: WorkspaceLeaf, plugin: MemPal) {
    super(leaf);
    this.plugin = plugin;
  }

  async onOpen() {
    await this.renderFile(null, null, false)
  }

  getIcon() {
    return "eye";
  }

  getViewType() {
    return LEAF_TYPE_HTML;
  }

  getDisplayText() {
    if (this.serverDisplayName) return this.serverDisplayName;
    return "MemPal HTML Leaf";
  }

  async onClose() {
    const workspace = this.app.workspace as any;
    if (workspace._mempalOriginalOpenLinkText) {
      workspace.openLinkText = workspace._mempalOriginalOpenLinkText;
      delete workspace._mempalOriginalOpenLinkText;
    }
  }  
  
  /**
   * Renders a vault file into the leaf using the active view and global contexts.
   * Cleans up the previous view, resolves all contexts, runs EJS, injects scripts,
   * renders markdown embeds, and sets up event handlers.
   * @param tFile - The file to render, or null to fall back to a default.
   * @param dFile - Pre-loaded DFile, or null to derive from the cache.
   * @param push - If true, pushes a history entry (default true).
   */
  async renderFile(tFile: TFile | null, dFile: DFile | null, push = true) {
    const { vault, metadataCache, workspace } = this.app;
    this.contentEl.empty();

    tFile ??= workspace.getActiveFile();
    if (!tFile) {
      this.contentEl.createEl('p', { text: 'No file to render.' });
      return;
    }

    dFile ??= {
      tFile,
      path: tFile.path,
      basename: tFile.basename,
      fm: metadataCache.getFileCache(tFile)?.frontmatter ?? {},
      body: await vault.cachedRead(tFile),
    };

    const settings = this.plugin.settings;
    const layout = resolveLayoutPath(this.app, settings);
    if (layout.error !== null) {
      this.contentEl.createEl('p', { text: layout.error });
      return;
    }
    try {
      const html = await ejs.renderFile(layout.layoutPath, {
        site: dFile,
        page: dFile,
        fm: dFile.fm,
        body: dFile.body,
        files: [dFile],
        viewsRootFolder: settings.viewsRootFolder,
      });
      this.contentEl.innerHTML = html;
    } catch (err) {
        console.error('MemPal: leaf render failed', err);
        this.contentEl.createEl('pre', { text: String(err) });
    }
  }

}
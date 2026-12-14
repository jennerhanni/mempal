/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/
          
import ejs from 'ejs';

import { ItemView, Notice, TFile, WorkspaceLeaf } from 'obsidian';
import { DFile } from '../libs/types.js';
import { findFileByBasename, hasLink, resolveLayoutPath } from '../libs/utils.js';
import { buildRenderData, getSiteFiles } from '../libs/render.js';
import { buildViewHeader } from './view-header.js';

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
    const f = this.getDefaultViewFile();
    // open the default view if one is set, otherwise just render the active note
    if (f) { await this.goViewFile(f); return; }
    await this.renderFile(null, null, false);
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

  site: DFile | null = null;
  page: DFile | null = null;
  private history: { site: string | null; page: string }[] = [];
  private historyIndex = -1;

  canGoBack() { return this.historyIndex > 0; }
  canGoForward() { return this.historyIndex < this.history.length - 1; }

  private async show(i: number) {
    const e = this.history[i];
    if (!e) return;
    this.historyIndex = i;
    this.site = e.site ? this.toDFile(this.app.vault.getAbstractFileByPath(e.site)) : null;
    await this.renderFile(this.app.vault.getAbstractFileByPath(e.page) as TFile, null, false);
  }
  goBack() { return this.show(this.historyIndex - 1); }
  goForward() { return this.show(this.historyIndex + 1); }
  refresh() { return this.renderFile(this.page?.tFile ?? null, null, false); }

  /** Resolve the Default View setting (a basename) to a file. */
  private getDefaultViewFile(): TFile | null {
    return findFileByBasename(this.app, this.plugin.settings.sitesDefaultView ?? '');
  }

  /** Switch to the given view file. */
  async goViewFile(f: TFile): Promise<void> {
    this.site = this.toDFile(f);
    await this.renderFile(f, null, true);
  }

  /** Switch to the Default View from settings. */
  async goHome(): Promise<void> {
    const f = this.getDefaultViewFile();
    if (!f) { new Notice('Set a Default View in the MemPal settings.'); return; }
    await this.goViewFile(f);
  }

  /** Switch to the view whose frontmatter slug matches. Returns false if none is found. */
  async goView(slug: string): Promise<boolean> {
    const f = this.app.vault.getMarkdownFiles().find((tf) => {
      const fm = this.app.metadataCache.getFileCache(tf)?.frontmatter;
      return fm?.slug === slug && hasLink(fm?.class, '🎓 View');
    });
    if (!f) { new Notice(`No view with slug ${slug}`); return false; }
    await this.goViewFile(f);
    return true;
  }

  private toDFile(f: unknown): DFile | null {
    if (!(f instanceof TFile)) return null;
    return {
      tFile: f, path: f.path, basename: f.basename,
      fm: this.app.metadataCache.getFileCache(f)?.frontmatter ?? {},
      body: '',
    };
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
    this.page = dFile;

    // header first, then a separate body element so the render can't wipe it
    buildViewHeader(this, this.contentEl);
    const body = this.contentEl.createDiv({ cls: 'view-content' });

    const settings = this.plugin.settings;
    const layout = resolveLayoutPath(this.app, settings);
    if (layout.error !== null) {
      body.createEl('p', { text: layout.error });
      return;
    }

    try {
      // until the leaf tracks a site, the page renders as its own site
      const site = this.site ?? dFile;
      const files = this.site ? getSiteFiles(site) : [dFile];
      const html = await ejs.renderFile(
        layout.layoutPath,
        buildRenderData(this.app, settings, site, dFile, files),
      );
      body.innerHTML = html;
    } catch (err) {
      console.error('MemPal: leaf render failed', err);
      body.createEl('pre', { text: String(err) });
    }
  }

}
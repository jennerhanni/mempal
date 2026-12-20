/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/
          
import ejs from 'ejs';

import { Component, ItemView, Notice, TFile, WorkspaceLeaf } from 'obsidian';
import { DFile, HistoryEntry } from '../libs/types.js';

import { 
  findFileByBasename, 
  getDestMap, 
  getEntryFile,
  hasLink, 
  LEAF_SCOPE_CLASS,
  resolveAssetVaultPath,
  resolveLayoutPath, 
  rewriteAssetUrls, 
  slugifyHeading 
} from '../libs/utils.js';

import { History } from '../libs/history.js';
import { buildRenderData, getSiteFiles, loadBody, makeMarkdown } from '../libs/render.js';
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
  private mdComponent: Component | null = null;
  private destFiles = new Map<string, TFile>(); 

  constructor(leaf: WorkspaceLeaf, plugin: MemPal) {
    super(leaf);
    this.plugin = plugin;
  }

  async onOpen() {
    this.registerEvent(this.app.vault.on('delete', (f) => {
      this.history.prune((e) => e.site === f || e.page === f);
      this.updateHeader();
    }));
    this.registerEvent(this.app.vault.on('rename', (f) => {
      if (f === this.page?.tFile || f === this.site?.tFile) void this.refresh();
    }));
    this.setupLinkClicks(this.contentEl);
    if (!(await this.goHome())) {
      this.contentEl.createEl('p', { text: 'Set a Default View in the MemPal settings.' });
    }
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

  async onClose() { }

  site: DFile | null = null;
  page: DFile | null = null;

  private history = new History<HistoryEntry>(
    100,
    (a, b) => a.site === b.site && a.page === b.page,
  );
  private headerEl!: HTMLElement;

  canGoBack() { return this.history.canBack; }
  canGoForward() { return this.history.canForward; }

  private async go(e: HistoryEntry | undefined) {
    if (!e) return;
    this.site = this.toDFile(e.site);
    await this.renderFile(e.page, null, false);
  }
  goBack() { return this.go(this.history.back()); }
  goForward() { return this.go(this.history.forward()); }

  refresh() {
    if (!this.page?.tFile) return;
    this.site = this.toDFile(this.site?.tFile);   // pick up renames and frontmatter edits
    return this.renderFile(this.page.tFile, null, false);
  }

  /** Rebuilds the header in place. Safe to call from anywhere. */
  updateHeader() {
    if (!this.headerEl) return;
    this.headerEl.empty();
    buildViewHeader(this, this.headerEl);
  }

  /** Resolve the Default View setting (a basename) to a file. */
  private getDefaultViewFile(): TFile | null {
    return findFileByBasename(this.app, this.plugin.settings.sitesDefaultView ?? '');
  }

  /** The site's landing page from its entryFile property, or null. */
  private getEntryFile(site: TFile): TFile | null {
    const raw = this.app.metadataCache.getFileCache(site)?.frontmatter?.entryFile;
    return raw ? findFileByBasename(this.app, String(raw)) : null;
  }

  /** Switch to a site, landing on its entryFile. */
  async goViewFile(f: TFile): Promise<void> {
    this.site = this.toDFile(f);
    const entry = this.getEntryFile(f);
    if (!entry) new Notice(`${f.basename}: entryFile is missing or not found.`);
    await this.renderFile(entry ?? f, null, true);
  }

  /** Switch to a page within the current site. With no site, go home. */
  async goPage(f: TFile): Promise<void> {
    if (!this.site) { await this.goHome(); return; }
    await this.renderFile(f, null, true);
  }

  /** Switch to the view by slug, then render a specific page inside it. */
  async goPageInView(slug: string, f: TFile): Promise<void> {
    if (!(await this.goView(slug))) return;
    await this.renderFile(f, null, true);
  }

  async goHome(): Promise<boolean> {
    const f = this.getDefaultViewFile();
    if (!f) { new Notice('Set a Default View in the MemPal settings.'); return false; }
    await this.goViewFile(f);
    return true;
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

  /** Scrolls the rendered page to the heading whose id matches the fragment. */
  private scrollToHeading(frag: string) {
    if (!frag || frag.startsWith('^')) return;
    this.contentEl.querySelector(`#${CSS.escape(slugifyHeading(frag))}`)?.scrollIntoView();
  }

  /** Builds a DFile from a TFile [TODO: possible duplicate?] */
  private toDFile(f: unknown): DFile | null {
    if (!(f instanceof TFile)) return null;
    return {
      tFile: f, path: f.path, basename: f.basename,
      fm: this.app.metadataCache.getFileCache(f)?.frontmatter ?? {},
      body: '',
    };
  }

  /** Re-creates each script element so the browser executes it. Inline scripts run in a block so their const/let can't collide across renders. */
  private activateScripts(root: HTMLElement) {
    root.querySelectorAll('script').forEach((old) => {
      const s = document.createElement('script');
      for (const attr of Array.from(old.attributes)) s.setAttribute(attr.name, attr.value);
      const inline = !old.src && (!old.type || old.type === 'text/javascript');
      s.textContent = inline ? `{\n${old.textContent}\n}` : old.textContent;
      old.replaceWith(s);
    });
  }

  /** Routes clicks on internal links to the leaf instead of a new Obsidian pane. */
  private setupLinkClicks(root: HTMLElement) {
    this.registerDomEvent(root, 'click', (ev) => {
      const a = (ev.target as HTMLElement | null)?.closest('a');
      if (!a) return;

      // data-href is Obsidian's link text; data-path and relative hrefs come from templates
      const raw = a.getAttribute('data-href') ?? a.getAttribute('data-path') ?? a.getAttribute('href') ?? '';
      if (!raw || raw === '#' || /^[a-z][a-z0-9+.-]*:/i.test(raw)) return;

      ev.preventDefault();
      ev.stopPropagation();
      const [link, ...rest] = raw.split('#');
      const frag = rest.pop() ?? '';
      if (!link) { this.scrollToHeading(frag); return; }

      // destination names (index.html, slug.html) map back to their vault files
      const file = this.destFiles.get(link.replace(/\.html$/, ''))
        ?? this.app.metadataCache.getFirstLinkpathDest(link, this.page?.path ?? '');
      if (!(file instanceof TFile)) { new Notice(`Not found: ${raw}`); return; }
 
      if (file.extension !== 'md') {
        void this.app.workspace.getLeaf('tab').openFile(file);
        return;
      }

      const newView = a.getAttribute('data-newview');
      void (newView ? this.goPageInView(newView, file) : this.goPage(file))
        .then(() => this.scrollToHeading(frag));
    }, true);
  }
  
  /**
   * Renders a vault file into the leaf using the active view and global contexts.
   * Cleans up the previous view, resolves all contexts, runs EJS, injects scripts,
   * renders markdown embeds, and sets up event handlers.
   * @param tFile - The file to render, or null to fall back to a default.
   * @param dFile - Pre-loaded DFile, or null to derive from the cache.
   * @param push - If true, pushes a history entry (default true).
   */
  async renderFile(tFile: TFile, dFile: DFile | null, push = true) {
    if (!this.site) { await this.goHome(); return; }
    const { vault, metadataCache } = this.app;
    this.contentEl.empty();

    dFile ??= {
      tFile,
      path: tFile.path,
      basename: tFile.basename,
      fm: metadataCache.getFileCache(tFile)?.frontmatter ?? {},
      body: await vault.cachedRead(tFile),
    };
    this.page = dFile;

    this.headerEl = this.contentEl.createDiv({ cls: 'mempal-header-host' });
    this.updateHeader();
    const body = this.contentEl.createDiv({ cls: ['view-content', LEAF_SCOPE_CLASS] });
  
    const settings = this.plugin.settings;
    const layout = resolveLayoutPath(this.app, settings);
    if (layout.error !== null) {
      body.createEl('p', { text: layout.error });
      return;
    }

    try {
      const files = getSiteFiles(this.site);
      
      const entry = getEntryFile(this.site, files);
      if (entry) await loadBody(this.app, entry);

      const destMap = getDestMap(this.site, files);
      if (!this.site.body && this.site.tFile) this.site.body = await vault.cachedRead(this.site.tFile);

      this.destFiles.clear();
      for (const [p, dest] of destMap) {
        const f = vault.getAbstractFileByPath(p);
        if (f instanceof TFile) this.destFiles.set(dest, f);
      }

      const mediaUrl = (f: TFile) => vault.getResourcePath(f);
      if (this.mdComponent) this.removeChild(this.mdComponent);
      this.mdComponent = this.addChild(new Component());
      const md = makeMarkdown({
        app: this.app, component: this.mdComponent, mode: 'leaf', page: dFile, destMap,
        imageUrl: (f) => vault.getResourcePath(f), stripEmojis: settings.stripEmojis
      });

      const html = await ejs.renderFile(
        layout.layoutPath,
        buildRenderData(this.app, settings, this.site, dFile, files, destMap, md, 'leaf', mediaUrl),
        { async: true },
      );
      const site = this.site;
      body.innerHTML = rewriteAssetUrls(html, (p) =>
        this.app.vault.adapter.getResourcePath(resolveAssetVaultPath(this.app, settings, site, p)));
      this.activateScripts(body);

    } catch (err) {
      console.error('MemPal: leaf render failed', err);
      body.createEl('pre', { text: String(err) });
      return;
    }

    const siteFile = this.site.tFile;
    if (push && siteFile) {
      this.history.push({ site: siteFile, page: tFile });
      this.updateHeader();   // back/forward buttons now reflect the new entry
    }
  }

}
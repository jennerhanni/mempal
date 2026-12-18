/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import {
  debounce,
  Keymap,
	Menu,
	Notice,
  PaneType,
	Plugin,
  TFile
} from 'obsidian';

import {
  loadSettings,
  saveSettings,
  openSettings,
	MemPalSettingsTab,
} from './libs/settings.js';

import { MemPalHtmlLeaf, LEAF_TYPE_HTML } from './leafs/mempal-html-leaf.js';

import { registerCommands } from './libs/commands.js';
import { initSearch } from './libs/search.js';  
import { MemPalSettings, RibbonInternals } from './libs/types.js';
import { registerFolderLinkOpener } from './libs/utils.js';

/**************************************************************************/
/* This is the plugin's entry point. Obsidian creates one instance of     */
/* this class when the plugin is enabled and calls {@link MemPal.onload}. */
/**************************************************************************/

export default class MemPal extends Plugin {

	/** The current settings, loaded in {@link MemPal.onload}. */
	declare settings: MemPalSettings;

	/********************************************************************/
	/* Called when the plugin is enabled. Register commands, views and  */
	/* event handlers here, so Obsidian can remove them when the plugin */
	/* is disabled.                                                     */
	/********************************************************************/
	
  async onload() {
		await loadSettings(this);

    // Load queries library
    initSearch(this);

    // Load src/style.css 
    await this.loadPluginStyle();

    // Set obsidian interface elements.
    this.setRibbonIcon();
    this.buildExpandedRibbon();
    this.applyRibbonVisibility();
    this.register(() => document.body.classList.remove('mempal-hide-other-ribbon'));
    this.setStatusBar();

    // Capture external folder links to avoid Obsidian's warning prompt
    registerFolderLinkOpener(this);

    // Register commands.
    registerCommands(this);

    // Register the leafs
    this.registerView(LEAF_TYPE_HTML, (leaf) => new MemPalHtmlLeaf(leaf, this));

		// This adds the plugin's settings interface.
		this.addSettingTab(new MemPalSettingsTab(this.app, this));

		// If the plugin hooks up any global DOM events (on parts of the app 
    // that doesn't belong to this plugin), using this function will 
    // automatically remove the event listener when this plugin is disabled.
		this.registerDomEvent(activeDocument, 'click', (_evt: MouseEvent) => {
			//new Notice('Click');
		});

		// When registering intervals, this function will automatically clear
    // the interval when the plugin is disabled.
		this.registerInterval(
			window.setInterval(() => console.log('setInterval'), 5 * 60 * 1000),
		);
	}

  /****************************/
  /** load global stylesheet **/
  /****************************/
    
  private async loadPluginStyle() {
    const adapter = this.app.vault.adapter;
    const cssPath = `${this.manifest.dir}/src/style.css`;
    const css = await adapter.read(cssPath);
  
    const styleEl = document.createElement("style");
    styleEl.textContent = css;
    document.head.appendChild(styleEl);
  
    this.register(() => styleEl.remove());
  } 

  /*********************/
  /** set ribbon icon **/
  /*********************/
  
  // Add a ribbon icon to open MemPal Settings 
  // Core MemPal ribbon buttons, in display order: settings, menu, open view, build view.
  private setRibbonIcon() {
    this.addRibbonIcon('landmark', 'MemPal Settings', (_evt: MouseEvent) => {
      new Notice('Opening MemPal Settings');
      openSettings(this);
    }).addClass('mempal-ribbon');

    this.addRibbonIcon('star', 'MemPal Menu Example', (evt) => {
      const menu = new Menu();
      menu.addItem((i) => i.setTitle('Settings').setIcon('settings').onClick(() => openSettings(this)));
      menu.addItem((i) => i.setTitle('Build site').setIcon('hammer').onClick(() => { /* build */ }));
      menu.showAtMouseEvent(evt);
    }).addClass('mempal-ribbon');

    this.addRibbonIcon('eye', 'MemPal: open view', () => {
      this.runCommand('mempal:open-view');
    }).addClass('mempal-ribbon');

    this.addRibbonIcon('hammer', 'MemPal: build view', () => {
      this.runCommand('mempal:build-view');
    }).addClass('mempal-ribbon');
  }

  /** Runs a registered command by its full id (`pluginId:commandId`). */
  private runCommand(id: string) {
    const commands = (this.app as unknown as {
      commands: { executeCommandById(id: string): boolean };
    }).commands;
    if (!commands.executeCommandById(id)) new Notice(`MemPal: command not found: ${id}`);
  }

  private ribbonEntries: { el: HTMLElement; id: string }[] = [];

  /** Hides or shows every ribbon icon that isn't ours (CSS only; Obsidian's own settings stay untouched). */
  applyRibbonVisibility() {
    document.body.classList.toggle('mempal-hide-other-ribbon', this.settings.hideOtherRibbonIcons);
  }
  
  /** Rebuilds the ribbon shortly after the last structural change (add, delete, reorder). */
  rebuildExpandedRibbon = debounce(() => this.buildExpandedRibbon(), 600, true);

  /** Saves settings and rebuilds the ribbon once, shortly after the last row edit. */
  saveAndRebuildRibbon = debounce(() => {
    void saveSettings(this).then(() => this.buildExpandedRibbon());
  }, 600, true);

  /** Removes our buttons from the DOM and from Obsidian's ribbon registry. */
  private clearExpandedRibbon() {
    const ribbon = this.app.workspace.leftRibbon as unknown as RibbonInternals;
    for (const { el, id } of this.ribbonEntries) {
      el.remove();
      try {
        ribbon.removeRibbonAction?.(id);
      } catch (e) {
        console.warn(`MemPal: could not unregister ribbon item ${id}`, e);
      }
    }
    this.ribbonEntries = [];
  }

  /** Recreates the extra ribbon buttons from settings (if enabled). */
  buildExpandedRibbon() {
    this.clearExpandedRibbon();
    if (!this.settings.showExpandedRibbon) return;

    const seen = new Set<string>();
    for (const item of this.settings.ribbonItems) {
      const title = item.tooltip.trim();
      if (!title) continue;
      if (seen.has(title)) {
        console.warn(`MemPal: duplicate ribbon tooltip "${title}" skipped`);
        new Notice(`Ribbon: duplicate tooltip "${title}" skipped. Tooltips must be unique.`);
        continue;
      }
      seen.add(title);

      const el = this.addRibbonIcon(item.icon.trim() || 'file-text', title, (evt: MouseEvent) => {
        void this.openRibbonFile(item.file, Keymap.isModEvent(evt));
      });
      el.addClass('mempal-ribbon');
      if (item.color) el.style.color = item.color;
      this.ribbonEntries.push({ el, id: `${this.manifest.id}:${title}` });
    }
  }

  /** Opens a note in the current tab, or in a new one on Ctrl/Cmd-click. */
  private async openRibbonFile(path: string, newLeaf: PaneType | boolean) {
    const f = this.app.vault.getAbstractFileByPath(path);
    if (!(f instanceof TFile)) {
      new Notice(path ? `Ribbon: file not found: ${path}` : 'Ribbon: no file set for this icon.');
      return;
    }
    await this.app.workspace.getLeaf(newLeaf).openFile(f);
  }
  
  /********************/
  /** set status bar **/
  /********************/
  
  // Add the date to the lower righthand status bar
  private setStatusBar() {
    const statusBarItemEl = this.addStatusBarItem();
    const d = new Date();
    const formatted = `${d.getDate()} 
                       ${d.toLocaleString('en-US', { month: 'short' })} ${d.getFullYear()}`;
    statusBarItemEl.setText(formatted);
  }

  /****************************/
  /** Activate the HTML Leaf **/
  /****************************/

  async activateHtmlLeaf(): Promise<MemPalHtmlLeaf> {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(LEAF_TYPE_HTML)[0];
    if (!leaf) {
      leaf = workspace.getLeaf('tab');
      await leaf.setViewState({ type: LEAF_TYPE_HTML, active: true });
    }
    workspace.revealLeaf(leaf);
    return leaf.view as MemPalHtmlLeaf;
  }

  /********************************************************************/
	/* Called when the plugin is disabled. Anything registered with the */
	/* `register*` helpers is cleaned up automatically.                 */
	/********************************************************************/
	 onunload() {
    this.rebuildExpandedRibbon.cancel();
    this.saveAndRebuildRibbon.cancel();
    void saveSettings(this);
    this.clearExpandedRibbon();
  }

}


/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import {
	Menu,
	Notice,
	Plugin,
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
import { MemPalSettings } from './libs/types.js';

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
    this.setStatusBar();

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

  /************************************/
  /** set ribbon icon and status bar **/
  /************************************/
  
  // Add a ribbon icon to open MemPal Settings 
  private setRibbonIcon() {    
    const ribbonIconEl = this.addRibbonIcon('landmark', 'MemPal', (_evt: MouseEvent) => {
			new Notice('Opening MemPal Settings');
      openSettings(this);
    });
    ribbonIconEl.addClass('mempal-ribbon');

    const buildEl = this.addRibbonIcon('hammer', 'MemPal: build site', () => {
      new Notice('foo');
    });
    buildEl.addClass('mempal-ribbon');
    
    this.addRibbonIcon('star', 'MemPal', (evt) => {
      const menu = new Menu();
      menu.addItem((i) => i.setTitle('Settings').setIcon('settings').onClick(() => openSettings(this)));
      menu.addItem((i) => i.setTitle('Build site').setIcon('hammer').onClick(() => { /* build */ }));
      menu.showAtMouseEvent(evt);
    });
  }  
  
  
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
	 onunload() {}

}


/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import {
	Modal,
	Notice,
	Plugin,
} from 'obsidian';
import {
  loadSettings,
  saveSettings,
  openSettings,
	DEFAULT_SETTINGS,
	type MemPalSettings,
	MemPalSettingTab,
} from './libs/settings.js';
import { registerCommands } from './libs/commands.js';

/**
 * The plugin's entry point. Obsidian creates one instance of this class
 * when the plugin is enabled and calls {@link MemPal.onload}.
 */
export default class MemPal extends Plugin {
	/** The current settings, loaded in {@link MemPal.onload}. */
	declare settings: MemPalSettings;

	/**
	 * Called when the plugin is enabled. Register commands, views and
	 * event handlers here, so Obsidian can remove them when the plugin
	 * is disabled.
	 */
	 async onload() {
		await loadSettings(this);
    registerCommands(this);

		// This creates an icon in the left ribbon.
		this.addRibbonIcon('landmark', 'MemPal', (_evt: MouseEvent) => {
			new Notice('Opening MemPal Settings');
      openSettings(this);
		});

		// This adds a status bar item to the bottom of the app. 
		const statusBarItemEl = this.addStatusBarItem();
		statusBarItemEl.setText('MemPal Status Text');

		// This adds a settings tab so the user can configure various aspects of the plugin
		this.addSettingTab(new MemPalSettingTab(this.app, this));

		// If the plugin hooks up any global DOM events (on parts of the app that doesn't belong to this plugin)
		// Using this function will automatically remove the event listener when this plugin is disabled.
		this.registerDomEvent(activeDocument, 'click', (_evt: MouseEvent) => {
			new Notice('Click');
		});

		// When registering intervals, this function will automatically clear the interval when the plugin is disabled.
		this.registerInterval(
			window.setInterval(() => console.log('setInterval'), 5 * 60 * 1000),
		);
	}

	/**
	 * Called when the plugin is disabled. Anything registered with the
	 * `register*` helpers is cleaned up automatically.
	 */
	 onunload() {}

}


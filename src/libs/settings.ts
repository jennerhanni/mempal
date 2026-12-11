/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import { App, PluginSettingTab, Setting } from 'obsidian';
import MemPal from '../main.js';

/****************************************************/
/* This interface defines the full plugin settings  */
/* object written to or read from data.json. 		*/
/****************************************************/

export interface MemPalSettings {
	mySetting: string;
}

/*****************************************************/
/** Specifies the factory defaults for all settings. */
/*****************************************************/

export const DEFAULT_SETTINGS: MemPalSettings = {
	mySetting: 'default',
};

/*****************************************************/
/** Specifies the factory defaults for all settings. */
/*****************************************************/

export async function openSettings(plugin: MemPal):Promise<void>
{
	const setting = (plugin.app as any).setting;
	await setting.open();
	setting.openTabById('mempal');
}

/****************************************************************/
/** Loads the saved settings, filling in defaults if necessary. */
/****************************************************************/

export async function loadSettings(plugin: MemPal) {
  plugin.settings = Object.assign(
    {},
    DEFAULT_SETTINGS,
    (await plugin.loadData()) as Partial<MemPalSettings>,
  );
}

/************************************************************/
/** Saves the current settings to the plugin's `data.json`. */
/************************************************************/

export async function saveSettings(plugin: MemPal) {
  await plugin.saveData(plugin.settings);
}

/******************************************************/
/** The plugin's tab in the Obsidian settings window. */
/******************************************************/

export class MemPalSettingTab extends PluginSettingTab {
	plugin: MemPal;

	constructor(app: App, plugin: MemPal) {
		super(app, plugin);
		this.plugin = plugin;
	}

	/**********************************************************/
	/** Builds the tab's content each time the user opens it. */
	/**********************************************************/

	display(): void {
		const { containerEl } = this;

		containerEl.empty();

		/**************************/
		/* */
		/**************************/		
		new Setting(containerEl)
			.setName('Settings #1')
			.setDesc("It's a secret")
			.addText((text) =>
				text
					.setPlaceholder('Enter your secret')
					.setValue(this.plugin.settings.mySetting)
					.onChange(async (value) => {
						this.plugin.settings.mySetting = value;
						await saveSettings(this.plugin);
					}),
			);
	}
}

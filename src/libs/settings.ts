/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import { App, Plugin, PluginSettingTab, Setting } from 'obsidian';
import MemPal from '../main.js';

/****************************************************/
/* This interface defines the full plugin settings  */
/* object written to or read from data.json. 		*/
/****************************************************/

export interface MemPalSettings {
  enabled: boolean;
  mode: 'fast' | 'thorough';
  cacheKey: string;
}

/*****************************************************/
/** Specifies the factory defaults for all settings. */
/*****************************************************/

export const DEFAULT_SETTINGS: MemPalSettings = {
	enabled: true,
  mode: 'fast',
  cacheKey: 'loremipsumippable'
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

export class MemPalSettingsTab extends PluginSettingTab {
  plugin: MemPal;

  constructor(app: App, plugin: MemPal) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    let { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName('Enable feature')
      .setDesc('Turns the feature on or off.')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.enabled)
        .onChange(async (value) => {
          this.plugin.settings.enabled = value;
          await this.plugin.saveData(this.plugin.settings);
        }));

    new Setting(containerEl)
      .setName('Mode')
      .addDropdown(dropdown => dropdown
        .addOption('fast', 'Fast')
        .addOption('thorough', 'Thorough')
        .setValue(this.plugin.settings.mode ?? 'fast')
        .onChange(async (value) => {
          this.plugin.settings.mode = value as 'fast' | 'thorough';
          await this.plugin.saveData(this.plugin.settings);
        }));

    new Setting(containerEl)
      .setName('Cache key')
      .setDesc('Alphanumeric only.')
      .addText(text => text
        .setValue(this.plugin.settings.cacheKey)
        .onChange(async (value) => {
          let trimmed = value.trim();
          if (!/^[a-z0-9]*$/i.test(trimmed)) return;
          this.plugin.settings.cacheKey = trimmed;
          await this.plugin.saveData(this.plugin.settings);
        }));
  }
}

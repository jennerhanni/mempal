/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import { App, Plugin, PluginSettingTab, Setting, SettingDefinitionItem } from 'obsidian';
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

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        name: 'Enable feature',
        desc: 'Turns the feature on or off.',
        control: { type: 'toggle', key: 'enabled' },
      },
      {
        name: 'Mode',
        control: {
          type: 'dropdown',
          key: 'mode',
          defaultValue: 'fast',
          options: { fast: 'Fast', thorough: 'Thorough' },
        },
      },
      {
        name: 'Cache key',
        desc: 'Alphanumeric only.',
        control: {
          type: 'text',
          key: 'cacheKey',
          placeholder: 'default',
          validate: (value: string) =>
            /^[a-z0-9]*$/i.test(value.trim()) ? undefined : 'Use letters and digits only.',
        },
      }
    ];
  }
}

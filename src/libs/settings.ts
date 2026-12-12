/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import { App, 
         Notice, 
         Plugin, 
         PluginSettingTab, 
         Setting, 
         SettingDefinitionItem } from 'obsidian';

import MemPal from '../main.js';

/****************************************************/
/* This interface defines the full plugin settings  */
/* object written to or read from data.json. 		*/
/****************************************************/

export interface MemPalSettings {
  enabled: boolean;
  mode: 'fast' | 'thorough';
  initResearchNotes: boolean;
  initInnerWorldNotes: boolean;
  initDailyNotes: boolean;
  ertSourceFolder: string;
  ertDestFolder: string;
  ertStripBrackets: boolean;
  ertExportCustomTemplates: string;
  views: string[];
}

/*****************************************************/
/** Specifies the factory defaults for all settings. */
/*****************************************************/

export const DEFAULT_SETTINGS: MemPalSettings = {
	enabled: true,
  mode: 'fast',
  initResearchNotes: true,
  initInnerWorldNotes: true,
  initDailyNotes: true,
  ertSourceFolder: '/Templates',
  ertDestFolder: '/Templates/csv',
  ertStripBrackets: true,
  ertExportCustomTemplates: '',
  views: []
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
        type: 'group', 
        heading: 'Initialize the Vault', 
        items: [
          {
            name: 'Include Research Notes',
            desc: 'Populate the vault with the basic research-related templates and example notes.',
            control: { 
              type: 'toggle', 
              key: 'initResearchNotes' 
            }
          },
          {
            name: 'Include Inner World Notes',
            desc: 'Populate the vault with place, alter, and group templates and example notes.',
            control: { 
              type: 'toggle', 
              key: 'initInnerWorldNotes' 
            }
          },
          {
            name: 'Include Daily Notes',
            desc: "Populate the vault with the daily note template and today's example note.",
            control: { 
              type: 'toggle', 
              key: 'initDailyNotes' 
            }
          }
        ]
      },
      { 
        type: 'group', 
        heading: 'Export Resource Templates', 
        items: [
          {
            name: 'Source Folder',
            desc: 'Folder containing template files.',
            control: {
              type: 'text',
              key: 'ertSourceFolder',
              placeholder: '/Templates'
            },
          },
          {
            name: 'Destination Folder',
            desc: 'Where CSV files should be written.',
            control: {
              type: 'text',
              key: 'ertDestFolder',
              placeholder: '/Templates'
            },
          },
          {
            name: 'Strip Wikilink Brackets',
            desc: 'Convert [[link]] → link.',
            control: {
              type: 'toggle',
              key: 'ertStripBrackets'
            },
          },
          {
            name: 'Only Export These Templates',
            desc: 'Comma-separated lowercase template filenames; if empty, all files in the source folder will be exported.',
            control: {
              type: 'text',
              key: 'ertExportCustomTemplates',
              placeholder: 'ex: entry-article,work'
            },
          },
          {
            name: 'Export',
            desc: 'Convert all files from source folder to CSV in destination folder.',
            render: (setting) => {
              setting.addButton((button) => 
                  button.setButtonText("Export")
                        .onClick(async () => {
                          new Notice('Exporting resource templates (not!)');
                        })
              );
            }
          }
        ] 
      },
      { type: 'group', 
        heading: 'Properties', 
        items: [
          {
            name: 'Populate Vault',
            desc: 'Description.',
          },
        ] 
      },
      { type: 'group', 
        heading: 'Taxonomy', 
        items: [
          {
            name: 'Populate Vault',
            desc: 'Description.',
          },
        ] 
      },
      { type: 'group', 
        heading: 'Templates', 
        items: [
          {
            name: 'Populate Vault',
            desc: 'Description.',
          },
        ] 
      },
      {
        type: 'list',
        heading: 'Sites',
        emptyState: 'No sites yet.',
        items: this.plugin.settings.views.map((siteSlug) => ({
          name: siteSlug,
          searchable: false,
        })),
      }
    ];
  }
}

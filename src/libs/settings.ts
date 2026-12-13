/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import { App, 
         FileSystemAdapter, 
         Notice, 
         PluginSettingTab, 
         Setting, 
         SettingDefinitionItem } from 'obsidian';

import { getDFilesFromQuery } from './search.js';
import { DFile, MemPalSettings, SiteAction } from './types.js';
import { openMdFile, openFolder, openUrlInBrowser, initViewFolder } from './utils.js'
import { resolveQuery } from './queries.js';
import { buildSite } from './sites.js';

import MemPal from '../main.js';

/*****************************************************/
/** Specifies the factory defaults for all settings. */
/*****************************************************/

export const DEFAULT_SETTINGS: MemPalSettings = {
	enabled: true,
  mode: 'fast',
  initAlternateFolder: '',
  initUseDataFolder: true,
  templatesSourceFolder: 'Templates',
  ertDestFolder: 'Templates/csv',
  ertStripBrackets: true,
  ertExportCustomTemplates: '',
  orphanNoteProperty: 'describedBy',
  orphanNoteKeyword: '🔑 Orphaned Note',
  reorderCustomTemplates: '',
  globalTemplateFolder: 'Views/global',
  projectsRootFolder: '/home/jenner/projects',
  viewsRootFolder: 'Views',
  properties: [],
  templates: [],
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


/******************************************/
/** Actions and icons for the Sites list. */
/******************************************/

const SITE_ACTIONS: SiteAction[] = [
  { 
    step: 0,
    icon: 'plus-square', 
    tooltip: 'Init View and Project Folders', 
    run: initViewFolder
  },
  { 
    step: 1,
    icon: 'square-arrow-out-up-right', 
    tooltip: 'Open Markdown file in Obsidian', 
    run: openMdFile 
  },
  { 
    step: 3,
    icon: 'folder-open', 
    tooltip: 'Open Project Folder in System Explorer', 
    run: openProjectFolder
  },
  { 
    step: 2,
    icon: 'folder-open', 
    tooltip: 'Open View Folder in System Explorer', 
    run: openViewFolder
  },
  { 
    step: 3,
    icon: 'eye', 
    tooltip: 'Open Site in HTML Leaf', 
    run: openSiteInHtmlLeaf 
  },
  { 
    step: 4,
    icon: 'hammer', 
    tooltip: 'Copy Files to Temp + Pass via EJS to Staging', 
    run: buildSite
  },
  { 
    step: 5,
    icon: 'binoculars', 
    tooltip: 'Open Staging Site in Browser, i.e. /var/www/site-slug/staging/index.html', 
    run: openLocalStagingSiteInBrowser
  },
  { 
    step: 6,
    icon: 'rocket', 
    tooltip: 'Copy Files from Staging to Public', 
    run: deploySite
  },
  { 
    step: 7,
    icon: 'binoculars', 
    tooltip: 'Open Public Site in Browser, i.e. /var/www/site-slug/public_html/index.html', 
    run: openLocalPublicSiteInBrowser
  },
  { 
    step: 8,
    icon: 'globe', 
    tooltip: 'Open Destination URL in Browser', 
    run: openDestinationUrlInBrowser 
  },
];

/** Placeholder: open the site in the HtmlLeaf. */
function openSiteInHtmlLeaf(_app: App, d: DFile): void {
  new Notice(`Open ${d.basename} in HTML Leaf (not!)`);
}

/** Open the View folder. */
function openViewFolder(app: App, d: DFile, settings: MemPalSettings): void {
  new Notice(`Open ${d.basename} View Folder in System Explorer`);
  const vaultRoot = (app.vault.adapter as FileSystemAdapter).getBasePath();
  const folderPath = `${vaultRoot}/${settings.viewsRootFolder}/${d.fm.slug}`;
  openFolder(folderPath);
}

/** Open the Project folder. This assumes a projects folder outside the vault, 
 * so it expects an absolute path.
 */
function openProjectFolder(app: App, d: DFile, settings: MemPalSettings): void {
  new Notice(`Open ${d.basename} Project Folder in System Explorer`);
  const folderPath = `${settings.projectsRootFolder}/${d.fm.slug}`;
  openFolder(folderPath);
}

/** Placeholder: copy the files from staging to the public folder. */
function deploySite(_app: App, d: DFile): void {
  new Notice(`Deploy ${d.basename} site from staging to public (not!)`);
}

/** Placeholder: Open the local Staging Site in the browser
 *  probably by calling openUrlInBrowser below.
*/
function openLocalStagingSiteInBrowser(_app: App, d: DFile): void {
  // openUrlInBrowser
  new Notice(`Open ${d.basename} staging in browser (not!)`);
}

/** Placeholder: Open the local Public Site in the browser
 *  probably by calling openUrlInBrowser below.
*/
function openLocalPublicSiteInBrowser(_app: App, d: DFile): void {
  // openUrlInBrowser()
  new Notice(`Open ${d.basename} public in browser (not!)`);
}

/** Placeholder: Open the destination URL in the browser
 *  probably by calling openUrlInBrowser below.
*/
function openDestinationUrlInBrowser(_app: App, d: DFile): void {
  // openUrlInBrowser()
  new Notice(`Open ${d.basename} destination URL in browser (not!)`);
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
        type: 'group', 
        heading: 'Initialize the Vault', 
        items: [
          {
            name: "Source Folder: Use Plugin's Default Data Folder",
            desc: 'This is plugins/mempal/data/init. If not enabled, you must enter an alternate source folder below.',
            control: {
              type: 'toggle',
              key: 'initUseDataFolder'
            },
          },
          {
            name: 'Optional: Alternative Source Folder',
            desc: 'If not using the plugin default, set your alternate vault source folder. Otherwise, leave empty.',
            control: {
              type: 'folder',
              key: 'initAlternateFolder',
              placeholder: 'Source'
            },
          },
          {
            name: "Initialize the Vault",
            desc: "Copy all template and example files from the plugin's 'data' folder into the vault.",
            render: (setting) => {
              setting.addButton((button) => 
                  button.setButtonText("Initialize")
                        .onClick(async () => {
                          new Notice('Initializing the vault (not!)');
                        })
              );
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
              type: 'folder',
              key: 'templatesSourceFolder',
              placeholder: 'Templates'
            },
          },
          {
            name: 'Destination Folder',
            desc: 'Where CSV files should be written.',
            control: {
              type: 'folder',
              key: 'ertDestFolder',
              placeholder: 'Templates/csv'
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
            name: 'Optional: Only Export These Templates',
            desc: 'Comma-separated lowercase template filenames to export. If empty, all files in the source folder will be exported.',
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
      { 
        type: 'group', 
        heading: 'Import Obsidian Notes from CSV', 
        items: [
          {
            name: 'Source CSV File',
            control: {
              type: 'file',
              key: 'importSourceCsvFile',
              filter: (file) => file.extension === 'md',
            },
          },
          {
            name: 'Notes will be saved in the files based on Class Type and the logic in the `all` script.',
            render: (setting) => {
              setting.addButton((button) => 
                  button.setButtonText("Create Notes")
                        .onClick(async () => {
                          new Notice('Importing notes from CSV (not!)');
                        })
              );
            }
          }
        ] 
      },
      { 
        type: 'group',
        heading: 'Enforce Bidirectionality',
        items: [
          {
            name: 'Ensure all files are bidirectionally linked using the inverse properties',
            render: (setting) => {
              setting.addButton((button) => 
                  button.setButtonText("Enforce")
                        .onClick(async () => {
                          new Notice('Enforcing bidirectionality (not!)');
                        })
              );
            }
          },
        ] 
      },
      { 
        type: 'group',
        heading: 'Reorder Properties',
        items: [
          {
            name: 'Optional: Only Reorder these Templates',
            desc: 'Comma-separated lowercase template filenames to reorder. If empty, all files will be reordered.',
            control: {
              type: 'text',
              key: 'reorderCustomTemplates',
              placeholder: 'ex: entry-article,work,entry-article'
            },
          },
          {
            name: 'Reorder Properties',
            desc: 'Reorder the properties of every note to match the template order.',
            render: (setting) => {
              setting.addButton((button) => 
                  button.setButtonText("Reorder")
                        .onClick(async () => {
                          new Notice('Reordering properties (not!)');
                        })
              );
            }
          },
        ] 
      },
      {
        type: 'list',
        heading: 'Manage Properties',
        emptyState: 'No properties yet.',
        items: this.plugin.settings.properties.map((propertySlug: string) => ({
          name: propertySlug,
          searchable: true,
        })),
      },
      {
        type: 'list',
        heading: 'Manage Resource Templates',
        emptyState: 'No templates yet.',
        items: this.plugin.settings.templates.map((templateSlug: string) => ({
          name: templateSlug,
          searchable: true,
        })),
      },
      { 
        type: 'group', 
        heading: 'Create New Template', 
        items: [
          {
            name: 'New Template Name',
            desc: 'All lowercase in the form class-classType with dashes for spaces.',
            control: {
              type: 'text',
              key: 'templatesCreateNew',
              placeholder: 'keyword-person'
            },
          },
          {
            name: 'Optional: Reference Template',
            desc: 'The lowercase template file to copy.',
            control: {
              type: 'file',
              key: 'templatesSourceToCopy',
              filter: (file) => file.extension === 'md',
            },
          },
          {
            name: 'Destination Folder',
            desc: 'Folder containing template files.',
            control: {
              type: 'folder',
              key: 'templatesSourceFolder',
              placeholder: 'Templates'
            },
          },
          {
            name: 'Create New Template',
            render: (setting) => {
              setting.addButton((button) => 
                  button.setButtonText("Create Template")
                        .onClick(async () => {
                          new Notice('Creating new template file (not!)');
                        })
              );
            }
          }
        ]
      },
      { 
        type: 'group', 
        heading: 'Tag Orphan Notes', 
        items: [
          {
            name: 'Define the Keyword File Name',
            desc: 'This file name will be enclosed in wikilinks and added to the desired property.',
            control: {
              type: 'text',
              key: 'orphanNoteKeyword',
              placeholder: '🔑 Orphaned Note'
            },
          },
          {
            name: 'Destination Property',
            desc: 'The property to which the defined Keyword wikilink will be appended.',
            control: {
              type: 'folder',
              key: 'orphanNoteProperty',
              placeholder: 'describedBy'
            },
          },
          {
            name: 'Tag all Orphaned Notes',
            render: (setting) => {
              setting.addButton((button) => 
                  button.setButtonText("Tag")
                        .onClick(async () => {
                          new Notice('Tagging orphaned notes (not!)');
                        })
              );
            }
          }
        ]
      },
      { 
        type: 'group', 
        heading: 'Set Site Base Folders', 
        items: [
          {
            name: 'Views Folder',
            desc: 'Override the default Views vault folder.',
            control: {
              type: 'folder',
              key: 'viewsRootFolder',
              placeholder: 'Views'
            },
          },
          {
            name: 'Projects Folder',
            desc: 'Set the absolute system path of the Projects folder; this is usually best stored outside the vault. If stored in the vault, use the absolute path through the vault.',
            control: {
              type: 'text',
              key: 'projectsRootFolder',
              placeholder: '/home/jenner/projects'
            },
          },
          {
            name: 'Global Template Folder',
            desc: 'Set the relative vault path of the global template folder. This probably should go in the Views folder.',
            control: {
              type: 'folder',
              key: 'globalTemplateFolder',
              placeholder: 'Views/global'
            },
          },
        ]
      },
      {
        type: 'list',
        heading: 'Manage Sites',
        emptyState: 'No sites yet.',
        items: getDFilesFromQuery('all-views').map((d) => {
          const slug = String(d.fm['slug'] ?? d.basename);
          const title = String(d.fm['title'] ?? '');
          return {
            name: slug,
            searchable: true,
            render: (setting: Setting) => {
              setting.setName(slug).setDesc(title);
              for (const action of SITE_ACTIONS) {
                setting.addExtraButton((btn) =>
                  btn.setIcon(action.icon)
                    .setTooltip(action.tooltip)
                    .onClick(() => { void action.run(this.app, d, this.plugin.settings); })
                );
              }
            },
          };
        }),
      }
    ];
  }
}

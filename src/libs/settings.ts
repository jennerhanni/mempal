/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import fs from 'fs';
import path from 'path';

import { App, 
         ColorComponent,
         FileSystemAdapter, 
         Notice, 
         PluginSettingTab, 
         setIcon,
         Setting, 
         SettingDefinitionItem,
         TextComponent } from 'obsidian';

import { emptyFolder,
         isUnsafeFolder,
         normalizeHex,
         openHtmlFileInBrowser,
         openMdFile, 
         openPathInNativeApp, 
         openUrlInBrowser, 
         initViewFolder,
         chgrpRecursive } from './utils.js';

import { FileSuggest } from '../libs/file-suggest.js';
import { getDFilesFromQuery } from './search.js';
import { DFile, MemPalSettings, RibbonItem, SiteAction } from './types.js';
import { buildSite } from './sites.js';
import { confirmAction } from '../modals/confirm.js';
import { reorderProperties } from './reorder.js';
import { exportResourceTemplates } from './export.js';
import { generateWorkTemplate, openWorkTemplate } from './work-template.js';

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
  ertCombineTemplates: false,
  orphanNoteProperty: 'describedBy',
  orphanNoteKeyword: '🔑 Orphaned Note',
  reorderCustomTemplates: '',
  hideOtherRibbonIcons: false,
  showExpandedRibbon: false,
  ribbonItems: [],
  stripEmojis: false,
  globalTemplateFolder: 'Views/global',
  projectsRootFolder: '/home/jenner/projects',
  viewsRootFolder: 'Views',
  zoteroFolder: 'Zotero',
  sitesDefaultView: '🕸️ Jennerville',
  properties: [],
  templates: [],
  views: []
};

/*****************************/
/** Opens the settings tab. **/
/*****************************/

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

/*******************************************/
/** Actions and icons for the Pandoc list. */
/*******************************************/

const PANDOC_ACTIONS: SiteAction[] = [
  { 
    step: 1,
    icon: 'plus-square', 
    tooltip: 'Init View and Project Folders', 
    run: initViewFolder
  },
  { 
    step: 2,
    icon: 'square-arrow-out-up-right', 
    tooltip: 'Open Markdown file in Obsidian', 
    run: openMdFile ,
    closeSettings: true
  },
  { 
    step: 3,
    icon: 'folder-open', 
    tooltip: 'Open Project Folder in System Explorer', 
    run: openProjectFolder
  },
  { 
    step: 4,
    icon: 'folder-open', 
    tooltip: 'Open View Folder in System Explorer', 
    run: openViewFolder
  },
  { 
    step: 6,
    icon: 'hammer', 
    tooltip: 'Build the project into the staging folder', 
    run: openViewFolder
  },
  { 
    step: 7,
    icon: 'sticky-note', 
    tooltip: 'Open Staging Site in Browser, i.e. /var/www/site-slug/staging/index.html', 
    run: openViewFolder
  },
]

  /******************************************/
/** Actions and icons for the Sites list. */
/******************************************/

const SITE_ACTIONS: SiteAction[] = [
  { 
    step: 1,
    icon: 'plus-square', 
    tooltip: 'Init View and Project Folders', 
    run: initViewFolder
  },
  { 
    step: 2,
    icon: 'square-arrow-out-up-right', 
    tooltip: 'Open Markdown file in Obsidian', 
    run: openMdFile ,
    closeSettings: true
  },
  { 
    step: 3,
    icon: 'folder-open', 
    tooltip: 'Open Project Folder in System Explorer', 
    run: openProjectFolder
  },
  { 
    step: 4,
    icon: 'folder-open', 
    tooltip: 'Open View Folder in System Explorer', 
    run: openViewFolder
  },
  {
    step: 5,
    icon: 'eye',
    tooltip: 'Open in HTML leaf',
    closeSettings: true,
    run: async (_app, d, _settings, plugin) => {
      if (!d.tFile) return;
      const leaf = await plugin.activateHtmlLeaf();
      await leaf.goViewFile(d.tFile);
    },
  },
  { 
    step: 6,
    icon: 'hammer', 
    tooltip: 'Copy Files to Temp + Pass via EJS to Staging', 
    run: buildSite
  },
  { 
    step: 7,
    icon: 'binoculars', 
    tooltip: 'Open Staging Site in Browser, i.e. /var/www/site-slug/staging/index.html', 
    run: openLocalStagingSiteInBrowser
  },
  { 
    step: 8,
    icon: 'rocket', 
    tooltip: 'Copy Files from Staging to Public', 
    run: deploySite,
    danger: true
  },
  { 
    step: 9,
    icon: 'binoculars', 
    tooltip: 'Open Public Site in Browser, i.e. /var/www/site-slug/public_html/index.html', 
    run: openLocalPublicSiteInBrowser
  },
  { 
    step: 10,
    icon: 'globe', 
    tooltip: 'Open Destination URL in Browser', 
    run: openDestinationUrlInBrowser 
  },
];

/** Open the View folder (inside the vault). */
function openViewFolder(app: App, d: DFile, settings: MemPalSettings): void {
  const vaultRoot = (app.vault.adapter as FileSystemAdapter).getBasePath();
  openPathInNativeApp(`${vaultRoot}/${settings.viewsRootFolder || 'Views'}/${d.fm.slug}`);
  new Notice(`Open ${d.basename} View Folder in System Explorer`);
}

/** Open the Project folder (absolute path, outside the vault). */
function openProjectFolder(_app: App, d: DFile, settings: MemPalSettings): void {
  openPathInNativeApp(`${settings.projectsRootFolder}/${d.fm.slug}`);
  new Notice(`Open ${d.basename} Project Folder in System Explorer`);
}

/** Open the staging build's index.html in the browser. */
function openLocalStagingSiteInBrowser(_app: App, d: DFile): void {
  openHtmlFileInBrowser(`${String(d.fm.stagingFolder ?? '').trim()}/index.html`);
  new Notice(`Open ${d.basename} staging in browser`);
}

/** Open the public build's index.html in the browser. */
function openLocalPublicSiteInBrowser(_app: App, d: DFile): void {
  openHtmlFileInBrowser(`${String(d.fm.publicFolder ?? '').trim()}/index.html`);
  new Notice(`Open ${d.basename} public in browser`);
}

/** Open the destination URL (e.g. jennerhanni.net) in the browser. */
function openDestinationUrlInBrowser(_app: App, d: DFile): void {
  openUrlInBrowser(String(d.fm.destUrl ?? ''));
  new Notice(`Open ${d.basename} destination URL in browser`);
}

/** Copy the staging build into the public folder, replacing its contents. */
async function deploySite(app: App, d: DFile): Promise<void> {
  const stagingFolder = String(d.fm.stagingFolder ?? '').trim();
  const publicFolder = String(d.fm.publicFolder ?? '').trim();
  if (!stagingFolder || !publicFolder) {
    new Notice('Deploy aborted: stagingFolder or publicFolder is not set.');
    return;
  }

  const vaultRoot = (app.vault.adapter as FileSystemAdapter).getBasePath();
  const staging = path.resolve(stagingFolder);
  const pub = path.resolve(publicFolder);

  if (isUnsafeFolder(pub, vaultRoot)) {
    new Notice(`Deploy aborted: refusing to empty unsafe public folder ${pub}`);
    return;
  }
  if (staging === pub || pub.startsWith(staging + path.sep) || staging.startsWith(pub + path.sep)) {
    new Notice('Deploy aborted: staging and public folders must not overlap.');
    return;
  }
  if (!fs.existsSync(staging) || (await fs.promises.readdir(staging)).length === 0) {
    new Notice('Deploy aborted: staging is missing or empty (build first).');
    return;
  }

  // the chgrp only works if the user has access to the group
  try {
    await emptyFolder(pub);
    await fs.promises.cp(staging, pub, { recursive: true });
    await chgrpRecursive(pub, 'www-data');
    new Notice(`Deployed ${d.basename} to ${pub}`);
  } catch (err) {
    console.error('MemPal: deploy failed', err);
    new Notice('Deploy failed (see console).');
  }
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

  /** One inline row: icon preview, icon name, tooltip, note picker, color picker + hex, clear. */
  private renderRibbonRow(setting: Setting, item: RibbonItem) {
    const save = () => this.plugin.saveAndRebuildRibbon();
    setting.settingEl.addClass('mempal-ribbon-row');
    setting.setName(item.tooltip || 'New icon');

    const preview = setting.controlEl.createSpan({ cls: 'mempal-ribbon-preview' });
    setIcon(preview, item.icon);

    setting.addText((t) => t
      .setPlaceholder('lucide-icon')
      .setValue(item.icon)
      .onChange(async (v) => {
        item.icon = v.trim();
        preview.empty();
        setIcon(preview, item.icon);
        await save();
      }));

    setting.addText((t) => t
      .setPlaceholder('Tooltip (unique)')
      .setValue(item.tooltip)
      .onChange(async (v) => {
        item.tooltip = v.trim();
        setting.setName(item.tooltip || 'New icon');
        await save();
      }));

    setting.addText((t) => {
      t.setPlaceholder('Note').setValue(item.file);
      new FileSuggest(this.app, t.inputEl, async (f) => {
        item.file = f.path;
        await save();
      });
      t.onChange(async (v) => {
        if (v.trim()) return;
        item.file = '';
        await save();
      });
    });

    let picker: ColorComponent;
    let hex: TextComponent;

    setting.addColorPicker((c) => {
      picker = c;
      c.setValue(item.color || '#888888').onChange(async (v) => {
        item.color = v;
        hex.setValue(v);
        await save();
      });
    });

    setting.addText((t) => {
      hex = t;
      t.setPlaceholder('#rrggbb').setValue(item.color).onChange(async (v) => {
        if (!v.trim()) {
          item.color = '';
        } else {
          const h = normalizeHex(v);
          if (!h) return;
          item.color = h;
          picker.setValue(h);
        }
        await save();
      });
    });

    setting.addExtraButton((b) => b
      .setIcon('rotate-ccw')
      .setTooltip('Use theme color')
      .onClick(async () => {
        item.color = '';
        hex.setValue('');
        picker.setValue('#888888');
        await save();
      }));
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
        heading: 'Set Templates Folder',
        items: [
          {
            name: 'Templates Folder',
            desc: 'Folder containing template files.',
            control: {
              type: 'folder',
              key: 'templatesSourceFolder',
              placeholder: 'Templates'
            },
          },
        ]
      },
      {
        type: 'group',
        heading: 'Generate Work Template',
        items: [
          {
            name: 'Generate work.md',
            desc: 'Rebuild work.md in the templates folder from zotlit-profile.default. This overwrites the existing work.md.',
            render: (setting) => {
              setting.addButton((button) =>
                button
                  .setButtonText('Generate')
                  .onClick(async () => {
                    button.setDisabled(true);
                    try {
                      await generateWorkTemplate(this.plugin);
                    } finally {
                      button.setDisabled(false);
                    }
                  }),
              );
              setting.addExtraButton((button) =>
                button
                  .setIcon('square-arrow-out-up-right')
                  .setTooltip('Open work.md in a tab')
                  .onClick(async () => {
                    if (await openWorkTemplate(this.plugin)) (this.app as any).setting.close();
                  }),
              );
            },
          },
        ]
      },
      { 
        type: 'group', 
        heading: 'Export Resource Templates', 
        items: [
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
            name: 'Combine Templates',
            desc: 'Also write combined.csv with one row per exported template. Columns are the union of all properties, each listed once.',
            control: {
              type: 'toggle',
              key: 'ertCombineTemplates'
            },
          },
          {
            name: 'Optional: Only Export These Templates',
            desc: 'Comma-separated lowercase template filenames to export. If empty, all files in the templates folder will be exported.',
            control: {
              type: 'text',
              key: 'ertExportCustomTemplates',
              placeholder: 'ex: entry-article,work'
            },
          },
          {
            name: 'Export',
            desc: 'Convert all files from templates folder to CSV in destination folder.',
            render: (setting) => {
              setting.addButton((button) => 
                  button.setButtonText("Export")
                        .onClick(async () => {
                          button.setDisabled(true);
                          try {
                            await exportResourceTemplates(this.plugin);
                          } finally {
                            button.setDisabled(false);
                          }
                        })
              );
            }
          }
        ] 
      },
      { 
        type: 'group',
        heading: 'Reorder Properties from Template',
        items: [
          {
            name: 'Optional: Only Reorder these Templates',
            desc: 'Comma-separated lowercase template filenames to reorder. If empty, all files will be reordered.',
            control: {
              type: 'text',
              key: 'reorderCustomTemplates',
              placeholder: 'ex: entry-article,work'
            },
          },
          {
            name: 'Reorder Properties',
            desc: 'Reorder the properties of every note to match the template order. Dry run reports what would change without editing any notes; the report is written to MemPal Reorder Dry Run.md in the vault root.',
            render: (setting) => {
              setting.addButton((button) =>
                button
                  .setButtonText('Dry run')
                  .onClick(async () => {
                    button.setDisabled(true);
                    try {
                      await reorderProperties(this.plugin, true);
                    } finally {
                      button.setDisabled(false);
                    }
                  }),
              );
              setting.addButton((button) =>
                button
                  .setButtonText('Reorder')
                  .onClick(async () => {
                    button.setDisabled(true);
                    try {
                      await reorderProperties(this.plugin);
                    } finally {
                      button.setDisabled(false);
                    }
                  }),
              );
            },
          },
        ] 
      },
      { 
        type: 'group', 
        heading: 'Create New Template', 
        items: [
          {
            name: 'New Template Name',
            desc: 'All lowercase in the form class-classType with dashes for spaces. Templates will be created in the templates folder.',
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
            name: 'Create New Template File',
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
        type: 'list',
        heading: 'Manage Properties',
        emptyState: 'No properties yet.',
        items: this.plugin.settings.properties.map((propertySlug: string) => ({
          name: propertySlug,
          searchable: true,
        })),
      },
      {
        type: 'group',
        heading: 'Set Ribbon Icon Options',
        items: [
          {
            name: 'Hide Non-MemPal Icons',
            desc: 'Hide every ribbon icon that does not belong to MemPal. This only hides them visually; your Obsidian ribbon settings are unchanged.',
            render: (setting) => {
              setting.addToggle((t) => t
                .setValue(this.plugin.settings.hideOtherRibbonIcons)
                .onChange(async (v) => {
                  this.plugin.settings.hideOtherRibbonIcons = v;
                  await saveSettings(this.plugin);
                  this.plugin.applyRibbonVisibility();
                }));
            },
          },
          {
            name: 'Show Expanded Ribbon',
            desc: 'Add the icons below to the ribbon. Each opens its note; Ctrl/Cmd-click opens it in a new tab. Tooltips must be unique.',
            render: (setting) => {
              setting.addToggle((t) => t
                .setValue(this.plugin.settings.showExpandedRibbon)
                .onChange(async (v) => {
                  this.plugin.settings.showExpandedRibbon = v;
                  await saveSettings(this.plugin);
                  this.plugin.buildExpandedRibbon();
                }));
            },
          }
        ],
      },
      {
        type: 'list',
        heading: 'Manage Ribbon Icons',
        emptyState: 'No ribbon icons yet.',
        addItem: {
          name: 'Add icon',
          action: async () => {
            const items = this.plugin.settings.ribbonItems;
            let n = items.length + 1;
            while (items.some((i) => i.tooltip === `New icon ${n}`)) n++;
            items.push({ tooltip: `New icon ${n}`, icon: 'file-text', file: '', color: '' });
            await saveSettings(this.plugin);
            this.update();
            this.plugin.rebuildExpandedRibbon();
          },
        },
        onReorder: async (oldIndex: number, newIndex: number) => {
          const items = this.plugin.settings.ribbonItems;
          const [moved] = items.splice(oldIndex, 1);
          if (moved) items.splice(newIndex, 0, moved);
          await saveSettings(this.plugin);
          this.plugin.rebuildExpandedRibbon();
        },
        onDelete: async (idx: number) => {
          this.plugin.settings.ribbonItems.splice(idx, 1);
          await saveSettings(this.plugin);
          this.update();
          this.plugin.rebuildExpandedRibbon();
        },
        items: this.plugin.settings.ribbonItems.map((item) => ({
          name: item.tooltip || 'New icon',
          searchable: false,
          render: (setting: Setting) => this.renderRibbonRow(setting, item),
        })),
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
              type: 'text',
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
        heading: 'Set Site Options', 
        items: [
          {
            name: "Strip Emojis",
            desc: 'Remove emojis from rendered output to make things look more professional.',
            control: {
              type: 'toggle',
              key: 'stripEmojis'
            },
          },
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
            name: 'Default View',
            desc: 'Set the view file to load when the HTML leaf is opened.',
            control: {
              type: 'file',
              key: 'sitesDefaultView',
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
            desc: 'Set the relative vault path of the global template folder. This should probably be Views.',
            control: {
              type: 'folder',
              key: 'globalTemplateFolder',
              placeholder: 'Views/global'
            },
          },
          {
            name: 'Zotero Folder',
            desc: 'Set the relative vault path of the Zotero folder which contains the media storage folder. This should probably be Zotero.',
            control: {
              type: 'folder',
              key: 'zoteroFolder',
              placeholder: 'Zotero'
            },
          },
          {
            name: 'Create a Site in two steps. First, create a new Site note using the Templater "all" script. Then, refresh MemPal Settings and find the new site in Manage Sites below.',
          }
        ]
      },
      {
        type: 'list',
        heading: 'Manage Sites',
        emptyState: 'No sites yet.',
        items: 
          getDFilesFromQuery('views-sites').map((d) => {
          const slug = String(d.fm['slug'] ?? d.basename);
          const title = String(d.fm['title'] ?? '');
          return {
            name: slug,
            searchable: true,
            render: (setting: Setting) => {
              setting.setName(slug).setDesc(title);
              for (const action of SITE_ACTIONS) {
                setting.addExtraButton((btn) => {
                  btn.setIcon(action.icon)
                    .setTooltip(action.tooltip)
                    .onClick(async () => {  
                      // ask first for destructive actions
                      if (action.danger) {
                        const ok = await confirmAction(
                          this.app,
                          action.tooltip,
                          `Run this action for ${slug}? The public folder's contents will be replaced.`,
                          'Deploy',
                        );
                        if (!ok) return;
                      }
                      // run the action
                      await action.run(this.app, d, this.plugin.settings, this.plugin);

                      // close the settings window for actions that open a note
                      if (action.closeSettings) (this.app as any).setting.close();
                    });
                  // red icon for destructive actions
                  if (action.danger) btn.extraSettingsEl.addClass('mempal-danger');
                });
              }
            },
          };
        })
      },
      {
        type: 'list',
        heading: 'Manage Pandoc Projects',
        emptyState: 'No pandoc projects yet.',
        items: 
          getDFilesFromQuery('views-pandoc').map((d) => {
          const slug = String(d.fm['slug'] ?? d.basename);
          const title = String(d.fm['title'] ?? '');
          return {
            name: slug,
            searchable: true,
            render: (setting: Setting) => {
              setting.setName(slug).setDesc(title);
              for (const action of PANDOC_ACTIONS) {
                setting.addExtraButton((btn) => {
                  btn.setIcon(action.icon)
                    .setTooltip(action.tooltip)
                    .onClick(async () => {  
                      // ask first for destructive actions
                      if (action.danger) {
                        const ok = await confirmAction(
                          this.app,
                          action.tooltip,
                          `Run this action for ${slug}? The public folder's contents will be replaced.`,
                          'Deploy',
                        );
                        if (!ok) return;
                      }
                      // run the action
                      await action.run(this.app, d, this.plugin.settings, this.plugin);

                      // close the settings window for actions that open a note
                      if (action.closeSettings) (this.app as any).setting.close();
                    });
                  // red icon for destructive actions
                  if (action.danger) btn.extraSettingsEl.addClass('mempal-danger');
                });
              }
            },
          };
        })
      }
    ];
  }
}

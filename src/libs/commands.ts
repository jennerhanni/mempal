/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import { 
	Editor,
	MarkdownView,
	type MarkdownFileInfo,
  Notice,
  WorkspaceLeaf
} from 'obsidian';

import { ExampleModal } from '../modals/example.js'
import { ViewPickerModal } from '../modals/view-picker.js';
import { ChoiceModal } from '../modals/choice.js';
import { buildJob, buildPage } from './jobs.js';
import { getDFileFromBasename, getDFilesFromQuery } from './search.js';
import { buildSite } from './sites.js';
import { openSettings, openStagingFolder, openLocalStagingSiteInBrowser } from './settings.js';
import { hexIdArray, openPdfFolder, openEpubFolder, openPdfFile, openEpubFile } from './utils.js';
import type { DFile } from './types.js';
import { MemPalHtmlLeaf } from '../leafs/mempal-html-leaf.js';

/**
 * Registers all MemPal commands with the Obsidian command palette.
 *
 * @remarks
 * Commands are registered here rather than in `main.ts` to keep the plugin
 * entry point focused on lifecycle management.
 * 
 * @param plugin - The MemPal plugin instanc
 */

export function registerCommands(plugin: any) {

  const folderCommands = [
    { id: 'open-site-folder', name: 'Open Site Folder', query: 'views-sites', run: openStagingFolder, prompt: 'Open staging folder for site...' },
    { id: 'open-pdf-folder',  name: 'Open PDF Folder',  query: 'views-jobs',  run: openPdfFolder,     prompt: 'Open PDF folder for job...' },
    { id: 'open-epub-folder', name: 'Open EPUB Folder', query: 'views-jobs',  run: openEpubFolder,    prompt: 'Open EPUB folder for job...' },
  ];

  for (const c of folderCommands) {
    plugin.addCommand({
      id: c.id,
      name: c.name,
      callback: () => {
        new ViewPickerModal(plugin.app, getDFilesFromQuery(c.query), (d) => {
          c.run(plugin.app, d);
        }, c.prompt).open();
      }
    });
  }

  // Open a simple modal
  plugin.addCommand({
    id: 'open-modal-simple',
    name: 'Open modal (simple)',
    callback: () => {
      new ExampleModal(plugin.app).open();
    },
  });

  // Open MemPal Settings
  plugin.addCommand({
    id: 'open-mempal-settings',
    name: 'Open MemPal Settings',
    callback: () => {
      openSettings(plugin);
    },
  });

  // Open the MemPal HTML Leaf
  plugin.addCommand({
    id: 'open-html-leaf',
    name: 'Open MemPal HTML leaf',
    callback: () => plugin.activateHtmlLeaf(),
  });

  // Build a site into its stagingFolder
  plugin.addCommand({
    id: 'build-site',
    name: 'Build Site',
    callback: () => {
      new ViewPickerModal(plugin.app, getDFilesFromQuery('views-sites'), async (d) => {
        await buildSite(plugin.app, d, plugin.settings);
      }, 'Build site...').open();
    },
  });

  // Build a job's PDF into its pdfFolder
  plugin.addCommand({
    id: 'build-pdf',
    name: 'Build PDF',
    callback: () => {
      new ViewPickerModal(plugin.app, getDFilesFromQuery('views-jobs'), async (d) => {
        await buildJob(plugin.app, d, plugin.settings, 'pdf');
      }, 'Build PDF for job...').open();
    },
  });

  // Build a job's EPUB into its epubFolder
  plugin.addCommand({
    id: 'build-epub',
    name: 'Build EPUB',
    callback: () => {
      new ViewPickerModal(plugin.app, getDFilesFromQuery('views-jobs'), async (d) => {
        await buildJob(plugin.app, d, plugin.settings, 'epub');
      }, 'Build EPUB for job...').open();
    },
  });

  // Export the current note as PDF or EPUB through a job's templates and folders
  plugin.addCommand({
    id: 'build-page',
    name: 'Build Page',
    callback: () => {
      const file = plugin.app.workspace.getActiveFile();
      const page = file && file.extension === 'md' ? getDFileFromBasename(file.basename) : null;
      if (!page) {
        new Notice('Build Page: open a markdown note first.');
        return;
      }
      new ChoiceModal<'pdf' | 'epub'>(plugin.app, ['pdf', 'epub'], (f) => f.toUpperCase(), (format) => {
        new ViewPickerModal(plugin.app, getDFilesFromQuery('views-jobs'), async (job) => {
          await buildPage(plugin.app, page, job, plugin.settings, format);
        }, `Build ${format.toUpperCase()} of ${page.basename} for job...`).open();
      }, 'Export as...').open();
    },
  });

  // Open a view: a site in the leaf or the browser, or a job's PDF or EPUB
  const openTargets: { label: string; job: boolean; run: (d: DFile) => void | Promise<void> }[] = [
    {
      label: 'Site (leaf)',
      job: false,
      run: async (d) => {
        const view = await plugin.activateHtmlLeaf();
        await view.goView(String(d.fm.slug));
      },
    },
    { label: 'Site (browser)', job: false, run: (d) => openLocalStagingSiteInBrowser(plugin.app, d) },
    { label: 'PDF',            job: true,  run: (d) => openPdfFile(plugin.app, d) },
    { label: 'EPUB',           job: true,  run: (d) => openEpubFile(plugin.app, d) },
  ];


  plugin.addCommand({
    id: 'open-view',
    name: 'Open View',
    callback: () => {
      new ViewPickerModal(plugin.app, getDFilesFromQuery('all-views'), (d) => {
        const isJob = getDFilesFromQuery('views-jobs').some((j) => j.path === d.path);
        const targets = openTargets.filter((t) => t.job === isJob);
        new ChoiceModal(plugin.app, targets, (t) => t.label, (t) => t.run(d), `Open ${d.basename}...`).open();
      }).open();
    },
  });
  
  // Add an editor command to perform an operation on the current editor instance
  plugin.addCommand({
    id: 'replace-selected',
    name: 'Replace selected content',
    editorCallback: (
      editor: Editor,
      _ctx: MarkdownView | MarkdownFileInfo,
    ) => {
      editor.replaceSelection('Sample editor command');
    },
  });

  plugin.addCommand({
    id: 'refresh-html-note-view',
    name: 'Refresh HTML Note View',
    callback: () => {
      const { workspace } = plugin.app;
      const views: MemPalHtmlLeaf[] = [];
      workspace.iterateAllLeaves((l: WorkspaceLeaf) => {
        if (l.view instanceof MemPalHtmlLeaf) views.push(l.view);
      });

      // prefer the most recently active leaf
      const recent = workspace.getMostRecentLeaf()?.view;
      const view = recent instanceof MemPalHtmlLeaf ? recent : views[0];
      void view?.refresh();
    },
  });

  plugin.addCommand({
    id: 'random-hex-string',
    name: 'Get Random Hex String',
    callback: async () => {
      const hexId = hexIdArray();
      const editor = plugin.app.workspace.getActiveViewOfType(MarkdownView)?.editor;
      
        // if (editor) {
        //   editor.replaceSelection(hexId);
        //   new Notice(`Inserted ${hexId}`);
        //   return;
        // }

        try {
          await navigator.clipboard.writeText(hexId);
          new Notice(`Copied ${hexId}`);
        } catch (e) {
          console.error('MemPal: clipboard write failed', e);
          new Notice(`Could not copy to the clipboard: ${hexId}`);
        }
    },
  });

  // This adds a complex command that can check whether the current state of the 
  // app allows execution of the command
  plugin.addCommand({
    id: 'open-modal-complex',
    name: 'Open modal (complex)',
    checkCallback: (checking: boolean) => {
      // Conditions to check
      const markdownView =
        plugin.app.workspace.getActiveViewOfType(MarkdownView);
      if (markdownView) {
        // If checking is true, we're simply "checking" if the command can be run.
        // If checking is false, then we want to actually perform the operation.
        if (!checking) {
          new ExampleModal(plugin.app).open();
        }
        return true;
      }
      return false;
    },
  });
}
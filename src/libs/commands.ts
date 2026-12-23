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

import { openSettings } from './settings.js';
import { ExampleModal } from '../modals/example.js'
import { ViewPickerModal } from '../modals/view-picker.js';
import { getDFilesFromQuery } from './search.js';
import { buildSite } from './sites.js';
import { hexIdArray } from './utils.js';
import { MemPalHtmlLeaf } from '../leafs/mempal-html-leaf.js';
import { spikePdf } from './pdf-spike.js';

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

  // Build a view's site into staging
  plugin.addCommand({
    id: 'build-view',
    name: 'Build View',
    callback: () => {
      const views = getDFilesFromQuery('all-views');
      new ViewPickerModal(plugin.app, views, async (d) => {
        await buildSite(plugin.app, d, plugin.settings);
      }).open();
    },
  });

  plugin.addCommand({
    id: 'open-view',
    name: 'Open View',
    callback: () => {
      const views = getDFilesFromQuery('all-views');
      new ViewPickerModal(plugin.app, views, async (d) => {
        const view = await plugin.activateHtmlLeaf();
        await view.goView(String(d.fm.slug));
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
    id: 'pdf-spike', 
    name: 'PDF spike (temporary)', callback: () => spikePdf() });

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
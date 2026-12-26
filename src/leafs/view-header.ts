/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import path from 'path';

import { setIcon } from 'obsidian';
import type { MemPalHtmlLeaf } from './mempal-html-leaf.js';
import { getDFileFromBasename } from '../libs/search.js';
import { flatten,
         getViewPaths,
         getZoteroCollectionUrl,
         hasLink,
         openMdFile,
         openPathInNativeApp } from '../libs/utils.js';

/** One button in the right-hand action group. */
interface HeaderButton {
  title: string;
  icon?: string;
  text?: string;
  hidden?: boolean;
  render?: (btn: HTMLButtonElement) => void;
  onClick: () => void | Promise<void>;
}

/** Adds each visible button to the container, with its icon, tooltip and click handler. */
function addButtons(container: HTMLElement, cls: string, buttons: HeaderButton[]) {
  for (const b of buttons) {
    if (b.hidden) continue;
    const btn = container.createEl('button', { cls, attr: { 'aria-label': b.title } });
    if (b.render) b.render(btn);
    else if (b.icon) setIcon(btn, b.icon);
    else if (b.text) btn.setText(b.text);
    btn.onclick = () => void b.onClick();
  }
}

/** Builds the view header (navigation, title, actions) at the top of the given element. */
export function buildViewHeader(leaf: MemPalHtmlLeaf, parent: HTMLElement): void {
  const { app, plugin, site, page } = leaf;
  const settings = plugin.settings;
  const header = parent.createDiv({ cls: 'view-header' });

  /*****************************************/
  /* left-hand page navigation and history */
  /*****************************************/

  const left = header.createDiv({ cls: 'view-header-left' })
                     .createDiv({ cls: 'view-header-nav-buttons' });
  addButtons(left, 'clickable-icon', [
    { title: 'Back', icon: 'arrow-left', onClick: () => leaf.goBack() },
    { title: 'Forward', icon: 'arrow-right', onClick: () => leaf.goForward() },
    { title: 'Home', icon: 'home', onClick: () => void leaf.goHome() },
    { title: 'Refresh', icon: 'rotate-ccw', onClick: () => leaf.refresh() },
  ]);

  /**************************/
  /* centered title section */
  /**************************/

  const titleBox = header.createDiv({ cls: 'view-header-title-container' });
  const title = titleBox.createDiv({ cls: 'view-header-title clickable-icon' });
  title.setText(`${site?.fm.icon ?? ''} ${site?.fm.title ?? site?.basename ?? ''}`.trim());
  title.onclick = () => void (site?.tFile ? leaf.goViewFile(site.tFile) : leaf.goHome());
    
  /********************************/
  /* right-hand page action icons */
  /********************************/

  const actions = header.createDiv({ cls: 'view-actions' });
  actions.setText(`${site?.fm.slug ?? ''} `);

  // a page is itself a view when it has both the View class and the Site classType
  const pageIsView = !!page
    && hasLink(page.fm.class, '🎓 View')
    && hasLink(page.fm.classType, '🔑 Site');

  // prefer the entry file's zoteroLink, falling back to the site's own
  const entryNames: string[] = [];
  if (site) flatten(site.fm.entryFile, entryNames);
  const entry = entryNames[0] ? getDFileFromBasename(entryNames[0]) : undefined;
  const zoteroUrl = getZoteroCollectionUrl(entry?.fm ?? {})
    || (site ? getZoteroCollectionUrl(site.fm) : '');

  const iconFile = app.vault.getAbstractFileByPath(
    `${settings.globalTemplateFolder}/asset/icons/zotero_16x16x32.png`);

  addButtons(actions, 'clickable-icon view-action', [
    {
      title: 'Open this file as a view',
      icon: 'eye',
      hidden: !pageIsView,
      onClick: () => leaf.goView(String(page!.fm.slug)),
    },
    {
      title: 'Open in Zotero',
      hidden: !zoteroUrl,
      render: (btn) => {
        if (iconFile && 'extension' in iconFile) {
          btn.createEl('img', {
            attr: { src: app.vault.adapter.getResourcePath(iconFile.path),
                    alt: 'Zotero', width: '16', height: '16' },
          });
        } else btn.setText('Z');
      },
      onClick: () => { window.open(zoteroUrl); },
    },
    {
      title: 'Open Markdown file in Obsidian',
      icon: 'square-arrow-out-up-right',
      hidden: !page,
      onClick: () => openMdFile(app, page!),
    },
    {
      title: 'Open View Folder in System Explorer',
      icon: 'folder-open',
      hidden: !site,
      onClick: () => openPathInNativeApp(getViewPaths(app, settings, site!).root),
    },
    {
      title: 'Open Project Folder in System Explorer',
      icon: 'folder-dot',
      hidden: !site,
      onClick: () => openPathInNativeApp(
        path.join(settings.projectsRootFolder, String(site!.fm.slug))),
    },
  ]);
}
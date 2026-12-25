/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import { App, FuzzySuggestModal } from 'obsidian';
import type { DFile } from '../libs/types.js';

/** Fuzzy picker over the vault's views, showing icon, slug and title. */
export class ViewPickerModal extends FuzzySuggestModal<DFile> {
  private views: DFile[];
  private onPick: (d: DFile) => void | Promise<void>;

  constructor(
    app: App, views: DFile[], onPick: (d: DFile) => void | Promise<void>,
    placeholder = 'Open view...',
  ) {
    super(app);
    this.views = views;
    this.onPick = onPick;
    this.setPlaceholder(placeholder);
  }

  getItems(): DFile[] {
    return this.views;
  }

  getItemText(d: DFile): string {
    const slug = String(d.fm.slug ?? d.basename);
    return `${d.fm.icon ?? ''} ${slug} ${d.fm.title ? '- ' + d.fm.title : ''}`.trim();
  }

  onChooseItem(d: DFile): void {
    void this.onPick(d);
  }
}
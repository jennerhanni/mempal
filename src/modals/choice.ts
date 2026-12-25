/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import { App, FuzzySuggestModal } from 'obsidian';

/** Fuzzy picker over any list of items. */
export class ChoiceModal<T> extends FuzzySuggestModal<T> {
  private items: T[];
  private label: (item: T) => string;
  private onPick: (item: T) => void | Promise<void>;

  constructor(
    app: App, items: T[], label: (item: T) => string,
    onPick: (item: T) => void | Promise<void>, placeholder = 'Choose...',
  ) {
    super(app);
    this.items = items;
    this.label = label;
    this.onPick = onPick;
    this.setPlaceholder(placeholder);
  }

  getItems(): T[] {
    return this.items;
  }

  getItemText(item: T): string {
    return this.label(item);
  }

  onChooseItem(item: T): void {
    void this.onPick(item);
  }
}
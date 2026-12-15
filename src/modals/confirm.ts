/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import { App, Modal, Setting } from 'obsidian';

/** A yes/no dialog. Resolves true on confirm, false on cancel or close. */
class ConfirmModal extends Modal {
  private answered = false;

  constructor(
    app: App,
    private readonly title: string,
    private readonly message: string,
    private readonly confirmText: string,
    private readonly onAnswer: (ok: boolean) => void,
  ) {
    super(app);
  }

  onOpen() {
    this.setTitle(this.title);
    this.contentEl.createEl('p', { text: this.message });

    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText('Cancel').onClick(() => this.finish(false)))
      .addButton((b) => b.setButtonText(this.confirmText).setWarning().setCta()
        .onClick(() => this.finish(true)));
  }

  /** Records the answer once, then closes. */
  private finish(ok: boolean) {
    this.answered = true;
    this.onAnswer(ok);
    this.close();
  }

  onClose() {
    this.contentEl.empty();
    // Esc or clicking outside counts as cancel
    if (!this.answered) this.onAnswer(false);
  }
}

/** Shows a confirmation dialog and resolves with the user's choice. */
export function confirmAction(
  app: App,
  title: string,
  message: string,
  confirmText = 'Confirm',
): Promise<boolean> {
  return new Promise((resolve) => {
    new ConfirmModal(app, title, message, confirmText, resolve).open();
  });
}
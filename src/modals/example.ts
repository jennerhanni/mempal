/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2024-2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import { Modal } from 'obsidian';

/** This modal shows a short message. */
export class ExampleModal extends Modal {
	 onOpen() {
		const { contentEl } = this;
		contentEl.setText('Woah!');
	}

	 onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

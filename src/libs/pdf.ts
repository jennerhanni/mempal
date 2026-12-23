/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import { pathToFileURL } from 'url';

/**
 * Prints a local HTML file to PDF through an off-screen Electron webview.
 * Page size and margins come from the page's own @page rule.
 * @param htmlPath - Absolute path of the HTML file.
 */
export async function printHtmlToPdf(htmlPath: string): Promise<Uint8Array> {
  const wv: any = document.createElement('webview');
  wv.style.cssText = 'position:fixed;left:-10000px;top:0;width:800px;height:600px;';
  wv.src = pathToFileURL(htmlPath).href;
  document.body.appendChild(wv);
  try {
    await new Promise<void>((resolve, reject) => {
      const t = window.setTimeout(() => reject(new Error('webview load timeout')), 60000);
      wv.addEventListener('did-finish-load', () => { window.clearTimeout(t); resolve(); }, { once: true });
    });
    await wv.executeJavaScript('document.fonts.ready.then(() => true)');
    return await wv.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true });
  } finally {
    wv.remove();
  }
}
import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';
import { Notice } from 'obsidian';
import { openHtmlFileInBrowser } from './utils.js';

const HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>
@page { size: A4; margin: 20mm; }
body { font-family: serif; }
section { break-before: page; }
section:first-child { break-before: auto; }
</style></head><body>
<section><h1>Page one 🧩</h1><p>First chapter.</p></section>
<section><h1>Page two</h1><p>Second chapter.</p></section>
<section><h1>Page three</h1><p>Third chapter.</p></section>
</body></html>`;

const PRINT = { pageSize: 'A4', printBackground: true, preferCSSPageSize: true };

async function viaWebview(url: string): Promise<Uint8Array> {
  const wv: any = document.createElement('webview');
  wv.style.cssText = 'position:fixed;left:-10000px;top:0;width:800px;height:600px;';
  wv.src = url;
  document.body.appendChild(wv);
  try {
    await new Promise<void>((resolve, reject) => {
      const t = window.setTimeout(() => reject(new Error('webview load timeout')), 15000);
      wv.addEventListener('did-finish-load', () => { window.clearTimeout(t); resolve(); }, { once: true });
    });
    return await wv.printToPDF(PRINT);
  } finally {
    wv.remove();
  }
}

async function viaRemote(url: string): Promise<Uint8Array> {
  const remote = (window as any).require('electron').remote;
  if (!remote) throw new Error('electron.remote is not available');
  const win = new remote.BrowserWindow({ show: false });
  try {
    await win.loadURL(url);
    return await win.webContents.printToPDF(PRINT);
  } finally {
    win.destroy();
  }
}

/** Temporary: tries both PDF routes on a static page and opens the result. */
export async function spikePdf(): Promise<void> {
  const html = path.join(os.tmpdir(), 'mempal-spike.html');
  const out = path.join(os.tmpdir(), 'mempal-spike.pdf');
  await fs.promises.writeFile(html, HTML, 'utf8');
  const url = pathToFileURL(html).href;

  const routes: [string, (u: string) => Promise<Uint8Array>][] = [
    ['webview', viaWebview],
    ['remote', viaRemote],
  ];
  for (const [name, run] of routes) {
    try {
      const data = await run(url);
      await fs.promises.writeFile(out, Buffer.from(data));
      new Notice(`PDF spike OK via ${name}: ${out}`);
      openHtmlFileInBrowser(out);
      return;
    } catch (err) {
      console.warn(`MemPal: PDF spike route "${name}" failed`, err);
    }
  }
  new Notice('PDF spike failed on both routes (see console).');
}
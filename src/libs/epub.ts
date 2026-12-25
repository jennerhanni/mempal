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
import { randomUUID } from 'crypto';
import JSZip from 'jszip';


/** Book-level metadata. Plain text; escaped when written. */
export interface EpubMeta {
  title: string;
  author: string;
  language: string;
  publisher?: string;
  date?: string;
  /** Cover image path relative to the staging folder, e.g. "media/cover.jpg". */
  coverHref?: string;
}


/** One XHTML file in the book. `title` is already XML-escaped (it came from a marker). */
export interface EpubSection {
  title: string;
  fileName: string;
  xhtml: string;
}


const SPLIT_RE = /<!--epub-split\s+title="([^"]*)"\s*-->/g;
const VOID_TAGS = 'br|hr|img|input|meta|link|col|source|wbr|area|base|embed|track|param';
const BOOLEAN_ATTRS = ['checked', 'disabled', 'open', 'hidden', 'controls', 'async', 'defer', 'selected', 'readonly'];
const NAMED_ENTITIES: Record<string, string> = {
  nbsp: '&#160;', mdash: '&#8212;', ndash: '&#8211;', hellip: '&#8230;', copy: '&#169;',
  lsquo: '&#8216;', rsquo: '&#8217;', ldquo: '&#8220;', rdquo: '&#8221;', times: '&#215;',
};
const SKIP_EXT = new Set(['.html', '.htm', '.pdf', '.epub']);
const MEDIA_TYPES: Record<string, string> = {
  '.xhtml': 'application/xhtml+xml', '.css': 'text/css',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2',
};


function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Splits one rendered document at <!--epub-split title="..."--> markers.
 * Each piece is re-wrapped with the original head and closing tags, and fragment links
 * (#id) that point at an id in another piece are rewritten to <file>#id.
 * Any non-blank content before the first marker becomes its own section.
 */
export function splitSections(rendered: string, fallbackTitle: string): EpubSection[] {
  const html = rendered.trimStart();
  const open = /<body[^>]*>/i.exec(html);
  const closeAt = html.toLowerCase().lastIndexOf('</body>');
  if (!open || closeAt < 0) throw new Error('rendered document has no <body>…</body>');


  const head = html.slice(0, open.index + open[0].length);
  const tail = html.slice(closeAt);
  const body = html.slice(open.index + open[0].length, closeAt);


  const marks = [...body.matchAll(SPLIT_RE)];
  const pieces: { title: string; content: string }[] = [];


  const lead = body.slice(0, marks[0]?.index ?? body.length);
  if (lead.trim()) pieces.push({ title: esc(fallbackTitle), content: lead });


  marks.forEach((m, i) => {
    const start = (m.index ?? 0) + m[0].length;
    const end = marks[i + 1]?.index ?? body.length;
    pieces.push({ title: m[1] ?? '', content: body.slice(start, end) });
  });


  const sections = pieces
    .filter((p) => p.content.trim())
    .map((p, i) => ({
      title: p.title,
      fileName: `sec-${String(i + 1).padStart(3, '0')}.xhtml`,
      xhtml: toXhtml(head + p.content + tail),
    }));


  // which file holds each id; the first definition wins
  const idFile = new Map<string, string>();
  for (const s of sections) {
    for (const m of s.xhtml.matchAll(/\sid="([^"]+)"/g)) {
      if (m[1] && !idFile.has(m[1])) idFile.set(m[1], s.fileName);
    }
  }


  // point fragment links at the file that holds the id
  for (const s of sections) {
    s.xhtml = s.xhtml.replace(/(\shref=")#([^"]+)"/g, (all, pre: string, id: string) => {
      const file = idFile.get(id);
      return file && file !== s.fileName ? `${pre}${file}#${id}"` : all;
    });
  }


  return sections;
}


/** Conservative HTML -> XHTML cleanup: void tags, boolean attributes, named entities, scripts. */
export function toXhtml(html: string): string {
  const voidRe = new RegExp(`<(${VOID_TAGS})\\b([^>]*?)\\s*/?>`, 'gi');
  const boolRe = new RegExp(`\\s(${BOOLEAN_ATTRS.join('|')})(?=[\\s/>])`, 'gi');


  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<[a-z][^>]*>/gi, (tag) => tag.replace(boolRe, (_m, a: string) => ` ${a.toLowerCase()}="${a.toLowerCase()}"`))
    .replace(voidRe, (_m, tag: string, attrs: string) => `<${tag}${attrs} />`)
    .replace(/&([a-z]+);/gi, (m, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? m);
}


/** Returns an error message if the string is not well-formed XML, else null. */
export function xhtmlError(xhtml: string): string | null {
  const doc = new DOMParser().parseFromString(xhtml, 'application/xhtml+xml');
  return doc.getElementsByTagName('parsererror')[0]?.textContent?.trim().slice(0, 300) ?? null;
}


async function listFiles(root: string, dir: string = root): Promise<string[]> {
  const out: string[] = [];
  for (const name of await fs.promises.readdir(dir)) {
    const full = path.join(dir, name);
    const st = await fs.promises.stat(full);
    if (st.isDirectory()) out.push(...(await listFiles(root, full)));
    else out.push(path.relative(root, full).split(path.sep).join('/'));
  }
  return out;
}


/**
 * Zips the sections plus every asset in `stagingDir` (css, fonts, media; same relative paths
 * the HTML already uses) into an EPUB 3 file at `outPath`.
 */
export async function writeEpub(
  stagingDir: string, outPath: string, meta: EpubMeta, sections: EpubSection[],
): Promise<void> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file('META-INF/container.xml',
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">' +
    '<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');


  const manifest: string[] = [];
  let n = 0;
  let coverId = '';


  for (const s of sections) {
    zip.file(`OEBPS/${s.fileName}`, s.xhtml);
    manifest.push(`<item id="${s.fileName.replace('.xhtml', '')}" href="${s.fileName}" media-type="application/xhtml+xml"/>`);
  }


  for (const rel of await listFiles(stagingDir)) {
    const ext = path.extname(rel).toLowerCase();
    if (SKIP_EXT.has(ext)) continue;
    const type = MEDIA_TYPES[ext];
    if (!type) {
      console.warn(`MemPal: skipping ${rel} in EPUB (unknown media type ${ext})`);
      continue;
    }
    zip.file(`OEBPS/${rel}`, await fs.promises.readFile(path.join(stagingDir, rel)));
    const id = `item-${++n}`;
    const isCover = rel === meta.coverHref;
    if (isCover) coverId = id;
    manifest.push(`<item id="${id}" href="${esc(encodeURI(rel))}" media-type="${type}"${isCover ? ' properties="cover-image"' : ''}/>`);
  }


  const lang = esc(meta.language || 'en');
  const toc = sections.map((s) => `<li><a href="${s.fileName}">${s.title}</a></li>`).join('\n');
  zip.file('OEBPS/nav.xhtml',
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}" lang="${lang}">` +
    `<head><title>${esc(meta.title)}</title></head><body>` +
    `<nav epub:type="toc" id="toc"><h1>Contents</h1><ol>\n${toc}\n</ol></nav></body></html>`);
  manifest.push('<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>');


  const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const spine = sections.map((s) => `<itemref idref="${s.fileName.replace('.xhtml', '')}"/>`).join('\n');
  zip.file('OEBPS/content.opf',
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="${lang}">` +
    '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">' +
    `<dc:identifier id="book-id">urn:uuid:${randomUUID()}</dc:identifier>` +
    `<dc:title>${esc(meta.title)}</dc:title>` +
    `<dc:language>${lang}</dc:language>` +
    `<dc:creator>${esc(meta.author)}</dc:creator>` +
    (meta.publisher ? `<dc:publisher>${esc(meta.publisher)}</dc:publisher>` : '') +
    (meta.date ? `<dc:date>${esc(meta.date)}</dc:date>` : '') +
    `<meta property="dcterms:modified">${modified}</meta>` +
    (coverId ? `<meta name="cover" content="${coverId}"/>` : '') +
    `</metadata>\n<manifest>\n${manifest.join('\n')}\n</manifest>\n<spine>\n${spine}\n</spine></package>`);


  const buf = await zip.generateAsync({ type: 'nodebuffer', mimeType: 'application/epub+zip', compression: 'DEFLATE' });
  await fs.promises.writeFile(outPath, buf);
}
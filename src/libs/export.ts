/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import { normalizePath, Notice } from 'obsidian';

import {
  getTemplateFiles,
  parseYamlFields,
  sanitizeTemplateMarkup,
} from './utils.js';

import MemPal from '../main.js';

/** Formats one value for CSV: wikilinks and ';' lists stay raw; commas/newlines get quoted. */
export function toCsvValue(value: string): string {
  if (value == null) return '';
  let v = String(value).trim();
  if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
  if (/^\[\[.*\]\]$/.test(v)) return v;
  if (v.includes(';')) return v;
  if (/[,\n]/.test(v)) return `"${v.replace(/"/g, '')}"`;
  return v;
}

/** The lines between the first two `---` fences, after template tags are removed; null if none. */
function yamlLinesOf(raw: string): string[] | null {
  const lines = sanitizeTemplateMarkup(raw).replace(/^\s+/, '').split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === '---');
  if (start === -1) return null;
  const end = lines.findIndex((l, i) => i > start && l.trim() === '---');
  return end === -1 ? null : lines.slice(start + 1, end);
}

/** One CSV row for the given columns; list values are joined with ';'. */
function csvRow(keys: string[], values: Map<string, string[]>): string {
  return keys.map((k) => toCsvValue((values.get(k) ?? []).join(';'))).join(',');
}

/** True if emptying this vault folder would be dangerous. */
function isUnsafeDest(dest: string, templates: string): boolean {
  return !dest || dest === '/' || dest === '.'
    || dest === templates
    || templates.startsWith(dest + '/');
}

/**
 * Deletes the .csv files in the destination folder, then writes one CSV per selected template
 * (all templates, or only the lowercase names in ertExportCustomTemplates), plus combined.csv
 * if ertCombineTemplates is on.
 */
export async function exportResourceTemplates(plugin: MemPal): Promise<void> {
  const { app, settings } = plugin;
  const adapter = app.vault.adapter;

  const dest = normalizePath(String(settings.ertDestFolder ?? '').trim());
  const templatesFolder = normalizePath(settings.templatesSourceFolder);
  if (isUnsafeDest(dest, templatesFolder)) {
    new Notice(`Export aborted: unsafe destination folder "${dest}".`);
    return;
  }

  const wanted = String(settings.ertExportCustomTemplates ?? '')
    .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const all = getTemplateFiles(app, settings);
  const files = wanted.length ? all.filter((f) => wanted.includes(f.basename.toLowerCase())) : all;
  const missing = wanted.filter((n) => !all.some((f) => f.basename.toLowerCase() === n));
  if (missing.length) new Notice(`Not found in ${templatesFolder}: ${missing.join(', ')}`);

  const parsed: { name: string; values: Map<string, string[]> }[] = [];
  for (const f of files) {
    const yaml = yamlLinesOf(await app.vault.read(f));
    if (!yaml) { console.warn(`MemPal export: no frontmatter in ${f.path}`); continue; }
    const values = parseYamlFields(yaml, settings.ertStripBrackets);
    if (values.size === 0) { console.warn(`MemPal export: no properties in ${f.path}`); continue; }
    parsed.push({ name: f.basename, values });
  }
  if (!parsed.length) {
    new Notice('Export aborted: no templates with properties were found.');
    return;
  }

  if (await adapter.exists(dest)) {
    for (const file of (await adapter.list(dest)).files) {
      if (file.toLowerCase().endsWith('.csv')) await adapter.remove(file);
    }
  } else {
    await adapter.mkdir(dest);
  }

  for (const { name, values } of parsed) {
    const keys = Array.from(values.keys());
    const csv = `${keys.map(toCsvValue).join(',')}\n${csvRow(keys, values)}\n`;
    await adapter.write(normalizePath(`${dest}/${name}.csv`), csv);
  }

  if (settings.ertCombineTemplates) {
    const columns = [...new Set(parsed.flatMap((p) => Array.from(p.values.keys())))];
    const rows = parsed.map((p) => csvRow(columns, p.values));
    const csv = `${columns.map(toCsvValue).join(',')}\n${rows.join('\n')}\n`;
    await adapter.write(normalizePath(`${dest}/combined.csv`), csv);
  }

  new Notice(`Exported ${parsed.length} template${parsed.length === 1 ? '' : 's'} to ${dest}`
    + (settings.ertCombineTemplates ? ' (plus combined.csv).' : '.'));
}
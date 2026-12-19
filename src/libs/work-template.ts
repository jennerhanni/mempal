/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import { normalizePath, Notice, parseYaml, TFile } from 'obsidian';

import MemPal from '../main.js';

const PROFILE_NAME = 'zotlit-profile.default';
const ANNOTATION_MARKER = /^---\s*zotlit:annotation\s*---\s*$/;

interface ProfileField { key?: unknown; js?: unknown }

/** Runs one profile expression against an empty Zotero item; undefined if it throws. */
function evalDefault(key: string, js: string): unknown {
  const quiet = { log() {}, warn() {}, error() {} };
  try {
    return new Function('zt', 'console', `return (\n${js}\n);`)({}, quiet);
  } catch (err) {
    console.warn(`MemPal: could not evaluate profile key "${key}"`, err);
    return undefined;
  }
}

/** YAML lines for one property; strings are double-quoted, empty values are left blank. */
function toYamlLines(key: string, value: unknown): string[] {
  if (Array.isArray(value)) {
    const items = value.flat(Infinity)
      .filter((x) => x !== null && x !== undefined && String(x).trim() !== '');
    return items.length
      ? [`${key}:`, ...items.map((x) => `  - ${JSON.stringify(String(x))}`)]
      : [`${key}:`];
  }
  if (typeof value === 'boolean' || typeof value === 'number') return [`${key}: ${value}`];
  if (typeof value !== 'string' || !value.trim()) return [`${key}:`];
  return [`${key}: ${JSON.stringify(value)}`];
}

/** Rebuilds work.md in the templates folder from the ZotLit profile's frontmatter definitions. */
export async function generateWorkTemplate(plugin: MemPal): Promise<void> {
  const { app, settings } = plugin;
  const adapter = app.vault.adapter;
  const folder = normalizePath(settings.templatesSourceFolder);

  let profilePath = '';
  for (const candidate of [`${folder}/${PROFILE_NAME}.md`, `${folder}/${PROFILE_NAME}`]) {
    if (await adapter.exists(candidate)) { profilePath = candidate; break; }
  }
  if (!profilePath) {
    new Notice(`Generate aborted: ${PROFILE_NAME} not found in ${folder}.`);
    return;
  }

  // keep only the profile definition: drop '---' fences and everything from the annotation marker on
  const lines = (await adapter.read(profilePath)).split(/\r?\n/);
  const marker = lines.findIndex((l) => ANNOTATION_MARKER.test(l));
  const head = (marker === -1 ? lines : lines.slice(0, marker)).filter((l) => l.trim() !== '---');

  let profile: unknown;
  try {
    profile = parseYaml(head.join('\n'));
  } catch (err) {
    console.error('MemPal: could not parse the ZotLit profile', err);
    new Notice('Generate aborted: the ZotLit profile is not valid YAML (see console).');
    return;
  }

  const fields = (profile as { frontmatter?: unknown } | null)?.frontmatter;
  if (!Array.isArray(fields) || fields.length === 0) {
    new Notice('Generate aborted: the profile has no frontmatter list.');
    return;
  }

  const out: string[] = ['---'];
  const seen = new Set<string>();
  for (const f of fields as (ProfileField | null)[]) {
    if (!f) continue;
    const key = typeof f.key === 'string' ? f.key.trim() : '';
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const value = typeof f.js === 'string' ? evalDefault(key, f.js) : undefined;
    out.push(...toYamlLines(key, value));
  }
  out.push('---', '');

  const target = normalizePath(`${folder}/work.md`);
  const existing = app.vault.getAbstractFileByPath(target);
  if (existing instanceof TFile) await app.vault.modify(existing, out.join('\n'));
  else await app.vault.create(target, out.join('\n'));

  new Notice(`Generated ${target} (${seen.size} properties).`);
}

/** Opens work.md in a new tab. Returns false if the file doesn't exist. */
export async function openWorkTemplate(plugin: MemPal): Promise<boolean> {
  const { app, settings } = plugin;
  const target = normalizePath(`${settings.templatesSourceFolder}/work.md`);
  const file = app.vault.getAbstractFileByPath(target);
  if (!(file instanceof TFile)) {
    new Notice(`${target} does not exist yet. Press Generate first.`);
    return false;
  }
  await app.workspace.getLeaf('tab').openFile(file);
  return true;
}
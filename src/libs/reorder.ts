import { Notice, normalizePath } from 'obsidian';
import MemPal from '../main.js';
import { getTemplateFiles } from './utils.js';

const REPORT_PATH = 'MemPal Reorder Report.md';
const DRY_RUN_REPORT_PATH = 'MemPal Reorder Dry Run.md';

const norm = (v: unknown) => JSON.stringify(v ?? null);

const parseList = (s: string) =>
  (s ?? '')
    .split(',')
    .map((x) => x.trim().toLowerCase().replace(/\.md$/, ''))
    .filter(Boolean);

export async function reorderProperties(plugin: MemPal, dryRun = false) {
  const { app, settings } = plugin;
  const reportPath = dryRun ? DRY_RUN_REPORT_PATH : REPORT_PATH;
  const prefix = normalizePath(settings.templatesSourceFolder) + '/';
  const only = parseList(settings.reorderCustomTemplates);

  const all = app.vault.getMarkdownFiles();
  let templates = getTemplateFiles(app, settings);
  if (only.length) {
    templates = templates.filter((f) => only.includes(f.basename.toLowerCase()));
  }
  const candidates = all.filter((f) => !f.path.startsWith(prefix));

  const done = new Set<string>();
  const unhandled: { path: string; props: string[] }[] = [];
  const skippedTemplates: string[] = [];
  const errors: string[] = [];
  const planned: { path: string; added: string[] }[] = [];
  let changed = 0;
  let matched = 0;

  for (const tpl of templates) {
    const tfm = app.metadataCache.getFileCache(tpl)?.frontmatter;
    if (!tfm || tfm.class == null || tfm.classType == null) {
      skippedTemplates.push(tpl.basename);
      continue;
    }
    const order = Object.keys(tfm);
    const cls = norm(tfm.class);
    const clsType = norm(tfm.classType);

    for (const file of candidates) {
      if (done.has(file.path)) continue;
      const fm = app.metadataCache.getFileCache(file)?.frontmatter;
      if (!fm || norm(fm.class) !== cls || norm(fm.classType) !== clsType) continue;

      done.add(file.path);
      matched++;

      const existing = Object.keys(fm);
      const extras = existing.filter((k) => !order.includes(k));
      const missing = order.filter((k) => !existing.includes(k));
      const target = [...order, ...extras];
      const inOrder =
        missing.length === 0 && target.every((k, i) => existing[i] === k);

      if (extras.length) unhandled.push({ path: file.path, props: extras });
      if (inOrder) continue;
      if (dryRun) {
        planned.push({ path: file.path, added: missing });
        changed++;
        continue;
      }

      try {
        await app.fileManager.processFrontMatter(file, (f) => {
          const snapshot: Record<string, unknown> = { ...f };
          for (const k of Object.keys(f)) delete f[k];
          for (const k of order) f[k] = k in snapshot ? snapshot[k] : null;
          for (const k of extras) f[k] = snapshot[k];
        });
        changed++;
      } catch (e) {
        console.error('MemPal reorder failed', file.path, e);
        errors.push(file.path);
      }
    }
  }

  await writeReport(plugin, reportPath, dryRun, planned, unhandled, skippedTemplates, errors);

  new Notice(
    `${dryRun ? 'Dry run' : 'Reorder'} done: ${templates.length} templates, ${matched} notes matched, ` +
      `${changed} ${dryRun ? 'would change' : 'updated'}, ${unhandled.length} with extra properties` +
      (errors.length ? `, ${errors.length} errors` : '') +
      `. See ${reportPath}`,
    8000,
  );

  new Notice(
    `Reorder done: ${templates.length} templates, ${matched} notes matched, ` +
      `${changed} updated, ${unhandled.length} with extra properties` +
      (errors.length ? `, ${errors.length} errors` : '') +
      (unhandled.length ? `. See ${REPORT_PATH}` : ''),
    8000,
  );
}

async function writeReport(
  plugin: MemPal,
  reportPath: string,
  dryRun: boolean,
  planned: { path: string; added: string[] }[],
  unhandled: { path: string; props: string[] }[],
  skippedTemplates: string[],
  errors: string[],
) {
  const { app } = plugin;
  const lines: string[] = [
    dryRun ? '# Reorder Dry Run (no notes were changed)' : '# Reorder Report',
    '',
    `Run: ${new Date().toLocaleString()}`,
    '',
  ];

  if (dryRun) {
    lines.push('## Notes that would be changed', '');
    if (planned.length) {
      for (const p of planned) {
        const added = p.added.length ? `adds empty: ${p.added.join(', ')}` : 'reorder only';
        lines.push(`- [[${p.path.replace(/\.md$/, '')}]]: ${added}`);
      }
    } else {
      lines.push('None.');
    }
    lines.push('');
  }

  lines.push('## Properties not in template (moved to bottom)', '');
  if (unhandled.length) {
    for (const u of unhandled) {
      lines.push(`- [[${u.path.replace(/\.md$/, '')}]]: ${u.props.join(', ')}`);
    }
  } else {
    lines.push('None.');
  }

  if (skippedTemplates.length) {
    lines.push('', '## Templates skipped (no class or classType)', '');
    for (const t of skippedTemplates) lines.push(`- ${t}`);
  }
  if (errors.length) {
    lines.push('', '## Errors', '');
    for (const e of errors) lines.push(`- [[${e.replace(/\.md$/, '')}]]`);
  }

  const content = lines.join('\n') + '\n';
  const existing = app.vault.getFileByPath(reportPath);
  if (existing) await app.vault.modify(existing, content);
  else await app.vault.create(reportPath, content);
}
/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import path from 'path';
import { App } from 'obsidian';
import type { DFile, MemPalSettings } from './types.js';
import { resolveQuery } from './queries.js';
import { getDFilesFromQuery } from './search.js';
import { getVaultRoot, getViewPaths, getZoteroUrl, hasLink, linkForm } from './utils.js';

type QueryArgs = Parameters<typeof resolveQuery>[1];

/** Finds every file whose publishTo contains the site's basename. */
export function getSiteFiles(site: DFile): DFile[] {
  const q = resolveQuery('property-match', {
    property: 'publishTo', op: 'contains', value: site.basename,
  });
  return q ? getDFilesFromQuery(q) : [];
}

/**
 * Builds the lookup functions templates can call. Create one per build or render,
 * so the query cache is shared across pages and starts fresh each time.
 */
export function makeHelpers(app: App, settings: MemPalSettings, site: DFile) {
  const cache = new Map<string, DFile[]>();

  const helpers = {
    /** Run a named library query, e.g. helpers.query('property-match', {...}). */
    query(name: string, args: QueryArgs): DFile[] {
      const key = JSON.stringify([name, args]);
      if (!cache.has(key)) {
        const q = resolveQuery(name, args);
        cache.set(key, q ? getDFilesFromQuery(q) : []);
      }
      return cache.get(key)!;
    },

    /** Pages whose `property` links to the given basename. */
    linkedTo(property: string, basename: string): DFile[] {
      return helpers.query('property-match', { property, op: 'contains', value: basename });
    },

    hasLink,
    linkForm,
    getZoteroUrl,
  };
  return helpers;
}

/** The single data object handed to layout.ejs, for both the site build and the leaf. */
export function buildRenderData(
  app: App,
  settings: MemPalSettings,
  site: DFile,
  page: DFile,
  files: DFile[],
  helpers = makeHelpers(app, settings, site),
) {
  const paths = getViewPaths(app, settings, site);
  return {
    site,
    page,
    fm: page.fm,
    body: page.body,
    files,
    paths,
    viewsRootFolder: settings.viewsRootFolder,
    viewHtmlFolder: paths.html,
    viewPartial: (slug: string, kind: 'header' | 'footer') =>
      path.join(
        getVaultRoot(app),
        settings.viewsRootFolder || 'Views',
        slug,
        '1-html',
        `${slug}-${kind}.ejs`,
      ),
    zoteroUrl: getZoteroUrl(site.fm),
    helpers,
  };
}
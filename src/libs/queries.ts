/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import type { QueryDef } from './types.js';

export const QUERIES_LIBRARY: Record<string, QueryDef> = {
  'all-views': {
    where: {
      op: 'and',
      children: [
        { property: 'class', op: 'is', value: '🎓 View' },
      ],
    },
    sort: { key: 'title', direction: 'asc' },
  },
};

/** Look up query in QUERIES_LIBRARY */
export function resolveQuery(query: string | QueryDef): QueryDef | null {
  if (typeof query === 'string') return QUERIES_LIBRARY[query] ?? null;
  return query;
}
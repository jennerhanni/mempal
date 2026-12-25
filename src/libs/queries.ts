/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

// This library looks up existing static queries by string, 
// or constructs and formats a query from args.

import type { QueryDef, Operator, QueryArgs, QueryEntry } from './types.js';

export const QUERIES_LIBRARY: Record<string, QueryEntry> = {
  'views-sites': {
    where: {
      op: 'and',
      children: [
        { property: 'class', op: 'is', value: '🎓 View' },
        { property: 'classType', op: 'is', value: '🔑 Site' },
      ],
    },
    sort: { key: 'title', direction: 'asc' },
  },
  'views-jobs': {
    where: {
      op: 'and',
      children: [
        { property: 'class', op: 'is', value: '🎓 View' },
        { property: 'classType', op: 'is', value: '🔑 Job' },
      ],
    },
    sort: { key: 'title', direction: 'asc' },
  },
  'views-jobs-sections': {
    where: {
      op: 'or',
      children: [
        {
          op: 'and',
          children: [
            { property: 'class', op: 'is', value: '🎓 View' },
            { property: 'classType', op: 'is', value: '🔑 Job' },
          ],
        },
        {
          op: 'and',
          children: [
            { property: 'class', op: 'is', value: '🎓 Entry' },
            { property: 'classType', op: 'is', value: '🔑 Section' },
          ],
        },
      ],
    },
    sort: { key: 'title', direction: 'asc' },
  },
  'all-views': matchQuery('class', 'is', '🎓 View'),
  'property-match': ({ property = '', op = 'is', value = '' }) =>
    matchQuery(property, op, value),
  'all-entry-articles': {
    where: {
      op: 'and',
      children: [
        { property: 'class', op: 'is', value: '🎓 Entry' },
        { property: 'classType', op: 'is', value: '🔑 Article' },
      ],
    },
    sort: { key: 'hasDate', direction: 'desc' },
  },
};

function matchQuery(property: string, op: Operator, value: string): QueryDef {
  return {
    where: { op: 'and', children: [{ property, op, value }] },
    sort: { key: 'title', direction: 'asc' },
  };
}

/** Resolve a library name (with optional args) or an inline QueryDef. */
export function resolveQuery(
  query: string | QueryDef,
  args: QueryArgs = {},
): QueryDef | null {
  if (typeof query !== 'string') return query;
  const entry = QUERIES_LIBRARY[query];
  if (!entry) return null;
  return typeof entry === 'function' ? entry(args) : entry;
}


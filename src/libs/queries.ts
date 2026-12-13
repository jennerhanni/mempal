import type { QueryDef } from './search.js';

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
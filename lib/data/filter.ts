import type { IndexEntry } from './schema';
import type { FilterState } from '@/stores/filterStore';

/** 判断物种是否匹配筛选条件 */
export function matchesFilter(entry: IndexEntry, filter: FilterState): boolean {
  if (filter.iucn.length && !filter.iucn.includes(entry.iucn)) return false;
  if (filter.realms.length && !filter.realms.some((r) => entry.realms.includes(r))) return false;
  if (filter.families.length && !filter.families.includes(entry.family.zh)) return false;
  if (filter.migratory !== null && entry.migratory !== filter.migratory) return false;
  if (filter.keyword) {
    const kw = filter.keyword.toLowerCase();
    if (
      !entry.names.zh.toLowerCase().includes(kw) &&
      !entry.names.en.toLowerCase().includes(kw) &&
      !entry.names.la.toLowerCase().includes(kw)
    ) return false;
  }
  return true;
}

/** 批量筛选 */
export function filterSpecies(entries: IndexEntry[], filter: FilterState): IndexEntry[] {
  return entries.filter((e) => matchesFilter(e, filter));
}

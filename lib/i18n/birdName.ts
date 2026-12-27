import type { Locale } from '@/lib/data/schema';
import type { IndexEntry } from '@/lib/data/schema';

/** 返回 "{zh/en} {Latin}" 形式的纯文本鸟名，用于 alt、title、aria-label 等 */
export function birdNameText(names: IndexEntry['names'], locale: Locale): string {
  return locale === 'zh'
    ? `${names.zh} ${names.la}`
    : `${names.en} ${names.la}`;
}

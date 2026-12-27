import { findSpeciesMentions } from './search';
import type { IndexEntry, Locale } from './schema';

export function mapPath(locale: Locale, id: string, month = 0, view: '2d' | '3d' = '2d') {
  const q = new URLSearchParams({ bird: id });
  if (Number.isInteger(month) && month > 0 && month <= 12) q.set('month', String(month));
  if (view === '3d') q.set('view', view);
  return '/' + locale + '/atlas?' + q.toString();
}

/** 只接受本地图鉴内的 id 与有效月份；不接受任意 URL 作为返回路径。 */
export function parseFocus(search: string, entries: IndexEntry[]) {
  const params = new URLSearchParams(search);
  const bird = entries.find((s) => s.id === params.get('bird'));
  const month = Number(params.get('month'));
  return {
    bird,
    month: bird && Number.isInteger(month) && month > 0 && month <= 12 ? month : 0,
    view: params.get('view') === '3d' ? ('3d' as const) : ('2d' as const),
    group: entries.find((s) => s.iucn === params.get('group'))?.iucn,
  };
}

export function exampleQuery(s: IndexEntry, locale: Locale, month: number) {
  const name = s.names[locale];
  if (s.migratory && month) {
    const other = month === 8 ? 4 : 8;
    return locale === 'zh'
      ? name + '在' + month + '月和' + other + '月的观测记录有什么不同？'
      : 'Compare observation records for ' + name + ' in months ' + month + ' and ' + other + '.';
  }
  return locale === 'zh' ? name + '生活在哪里？' : 'Where does the ' + name + ' live?';
}

const CN_MONTHS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
export const EN_MONTHS = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const EN_MONTH_PATTERN = new RegExp('\\b(?:' + EN_MONTHS.slice(1).map((m) => m.slice(0, 3) + '(?:' + m.slice(3) + ')?').join('|') + '|Sept)\\b', 'gi');

function normalizeMonths(text: string) {
  return text.normalize('NFKC')
    .replace(EN_MONTH_PATTERN, (m) => EN_MONTHS.findIndex((n) => n.slice(0, 3).toLowerCase() === m.slice(0, 3).toLowerCase()) + '月')
    .replace(/\bmonths?\s+(-?\d+)(?:\s+(?:and|vs\.?|to|or)\s+(-?\d+))?/gi, (_, first, second) => first + '月' + (second ? '、' + second + '月' : ''))
    .replace(/([零〇一二三四五六七八九十\d]+)\s*(?=(?:和|与|、|跟|比)\s*[零〇一二三四五六七八九十\d]+\s*月)/g, '$1月');
}

/** 保留原顺序、重复项和非法月份，交给调用方澄清，而不是截取合法的尾数。 */
export function readMonths(text: string): number[] {
  return Array.from(normalizeMonths(text).matchAll(/(-?\d+(?:\.\d+)?|[零〇一二三四五六七八九十]+)\s*月/g), ([, m]) =>
    /^\d+$/.test(m) ? Number(m) : CN_MONTHS.indexOf(m),
  );
}

export type RecordFocus = { entry: IndexEntry; month?: number };

export function mentionedEntries(text: string, entries: IndexEntry[]) {
  const ids = new Set(findSpeciesMentions(text, entries).map((s) => s.id));
  return entries.filter((e) => ids.has(e.id));
}

// 只承接省略主语的问题；出现非指代词时宁可询问鸟名，也不沿用上一个物种。
function implicitSubject(text: string) {
  return !normalizeMonths(text)
    .replace(/[一二三四五六七八九十\d]+\s*月/g, ' ')
    .replace(/请|帮我|再|那|把|它|这只|这种|这个|此鸟|上次|之前|当前|换|改|跟|和|与|对比|比较|看看?|在|到|比|一下|呢|的|了|有|没|是|也|就|呢|吗|多少|几条|多|少|条|记录|观测|观察|数据|分布|数量|情况|相差|差|分别|什么|不同|区别|怎样|如何|怎么样/g, '')
    .replace(/\b(?:what|how|about|compare|please|show|me|it|its|and|with|to|the|in|for|of|vs|this|that|bird|observations?|records?|sightings?|counts?|many|difference|between|there|are|were)\b/gi, '')
    .replace(/[\s\p{P}]/gu, '');
}

/** 单月查询和两月比较共用入口。只有一个明确对象时才解析“它”。 */
export function recordRequest(
  question: string, entries: IndexEntry[], locale: Locale, focus?: RecordFocus,
): { entry: IndexEntry; months: number[] } | { clarify: string } | null {
  const text = question.trim();
  const months = readMonths(text);
  if (!months.length) return null;
  const zh = locale === 'zh';
  const compare = /比较|对比|比一?比|比一下|比.{0,8}月|相差|差距|差多少|哪个月|哪月|compare|difference|versus|\bvs\b|more|fewer/i.test(text);
  const counted = /记录|观测|观察|多少条|几条|数量|分布图|records?|observations?|sightings?|counts?/i.test(text);
  // 不能用记录数量代替习性、位置或迁徙原因。
  if (!counted && /吃|叫声|迁|习性|繁殖|越冬|在哪|哪里|哪儿|为何|为什么|食物|天气|migrat|feed|diet|breed|where|why|weather/i.test(text)) return null;
  if (!counted && !compare && !/月.{0,5}[？?。！!]*$/.test(normalizeMonths(text))) return null;
  if (months.some((m) => !Number.isInteger(m) || m < 1 || m > 12) || months.length > 2) {
    return { clarify: zh ? '请指定一个或两个有效月份（1 月至 12 月）。' : 'Please specify one or two months from January to December.' };
  }
  const named = mentionedEntries(text, entries);
  const entry = named.length ? named[0] : implicitSubject(text) ? focus?.entry : undefined;
  if (!entry || named.length > 1) {
    return { clarify: zh ? '要查哪一种鸟？请只指定一个图鉴中的鸟名和月份。' : 'Which bird? Please name one atlas species and the month(s).' };
  }
  if (compare && months.length === 1) {
    if (entry.id !== focus?.entry.id || !focus.month) {
      return { clarify: zh ? '还要和几月比较？请给出两个不同的月份。' : 'Which other month? Please name two different months.' };
    }
    months.unshift(focus.month);
  }
  if (months[0] === months[1]) {
    return { clarify: zh ? '两个月份相同，请指定两个不同的月份再比较。' : 'These months are the same. Please name two different months.' };
  }
  return { entry, months };
}

export function recordComparison(question: string, entries: IndexEntry[], locale: Locale) {
  const result = recordRequest(question, entries, locale);
  return result && 'months' in result && result.months.length === 2 ? result : null;
}

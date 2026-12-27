import type { Locale, Species } from '@/lib/data/schema';
import { DIET_LABELS, HABITAT_LABELS, IUCN_LABELS, REALM_LABELS } from '@/lib/data/labels';

/**
 * RAG 第一步：把每个物种的资料切成可以单独引用的小段（passage）。
 * - intro：维基百科简介，按句子切开再拼成不超过上限的段落，相邻段落重叠一句
 * - profile / migration / season：由图鉴的结构化数据（体长、保护等级、航线、逐月观测）生成的事实段
 */

export type PassageKind = 'intro' | 'profile' | 'migration' | 'season';

export interface Passage {
  /** 形如 grus-japonensis#zh-2，全局唯一且稳定 */
  id: string;
  speciesId: string;
  lang: Locale;
  kind: PassageKind;
  /** 段落所属物种的名字（当前语言 + 拉丁名），检索时与正文一起建索引 */
  title: string;
  text: string;
  source: { name: string; url: string };
}

export const MAX_CHARS: Record<Locale, number> = { zh: 220, en: 520 };

/** 按句子切分，保留句末标点 */
export function splitSentences(text: string, lang: Locale): string[] {
  const out: string[] = [];
  for (const para of text.split(/\n+/)) {
    const p = para.trim();
    if (!p) continue;
    const parts = lang === 'zh' ? p.split(/(?<=[。！？；])/) : p.split(/(?<=[.!?])\s+(?=[A-Z"'(\[])/);
    for (const s of parts) if (s.trim()) out.push(s.trim());
  }
  return out;
}

/** 把句子装进不超过 max 字符的段落；相邻段落重叠上一段的最后一句，避免一句话被切断语境 */
export function packSentences(sentences: string[], max: number, joiner: string): string[] {
  const chunks: string[] = [];
  let cur: string[] = [];
  let len = 0;
  for (const s of sentences) {
    if (cur.length && len + s.length > max) {
      chunks.push(cur.join(joiner));
      const last = cur[cur.length - 1];
      cur = last.length < max / 2 ? [last] : [];
      len = cur.reduce((a, x) => a + x.length, 0);
    }
    // 单句超长时硬切
    if (s.length > max) {
      for (let i = 0; i < s.length; i += max) chunks.push(s.slice(i, i + max));
      cur = [];
      len = 0;
      continue;
    }
    cur.push(s);
    len += s.length;
  }
  if (cur.length) chunks.push(cur.join(joiner));
  // 重叠可能让最后一段只剩重复的那一句，去掉
  return chunks.filter((c, i) => i === 0 || !chunks[i - 1].endsWith(c));
}

export function chunkText(text: string, lang: Locale): string[] {
  return packSentences(splitSentences(text, lang), MAX_CHARS[lang], lang === 'zh' ? '' : ' ');
}

const MONTH_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthName = (m: number, lang: Locale) => (lang === 'zh' ? m + ' 月' : MONTH_EN[m - 1]);
const coord = (lat: number, lng: number) =>
  `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(1)}°${lng >= 0 ? 'E' : 'W'}`;

function countryNames(codes: string[], lang: Locale): string[] {
  const dn = new Intl.DisplayNames([lang === 'zh' ? 'zh-Hans' : 'en'], { type: 'region' });
  return codes.map((c) => {
    try {
      return dn.of(c) ?? c;
    } catch {
      return c;
    }
  });
}

function profileText(sp: Species, lang: Locale): string {
  const zh = lang === 'zh';
  const sep = zh ? '、' : ', ';
  const iucn = IUCN_LABELS[sp.iucn][lang] + (zh ? `（${sp.iucn}）` : ` (${sp.iucn})`);
  const realms = sp.realms.map((r) => REALM_LABELS[r][lang]).join(sep);
  const habitat = sp.habitat.map((h) => HABITAT_LABELS[h][lang]).join(sep);
  const diet = sp.diet.map((d) => DIET_LABELS[d][lang]).join(sep);
  const countries = countryNames(sp.countries.slice(0, 12), lang).join(sep);
  return zh
    ? `${sp.names.zh}（${sp.names.la}）属于${sp.order.zh}${sp.family.zh}。体长约 ${sp.sizeCm} 厘米。IUCN 红色名录保护等级：${iucn}。` +
        `分布的生物地理界：${realms}。栖息地：${habitat}。食性：${diet}。${sp.migratory ? '是候鸟，会季节性迁徙。' : '是留鸟，全年大致生活在同一区域。'}` +
        `有观测记录的国家和地区共 ${sp.countries.length} 个${countries ? '，包括' + countries : ''}。GBIF 观测记录约 ${sp.occurrences} 条。`
    : `The ${sp.names.en} (${sp.names.la}) belongs to the family ${sp.family.la} (${sp.family.en}), order ${sp.order.la}. Body length is about ${sp.sizeCm} cm. ` +
        `IUCN Red List status: ${iucn}. Biogeographic realms: ${realms}. Habitat: ${habitat}. Diet: ${diet}. ` +
        `${sp.migratory ? 'It is migratory.' : 'It is a resident bird that stays in roughly the same area all year.'} ` +
        `It has been recorded in ${sp.countries.length} countries and territories${countries ? ', including ' + countries : ''}. GBIF holds about ${sp.occurrences} occurrence records.`;
}

function seasonText(sp: Species, lang: Locale): string | null {
  const total = sp.months.reduce((a, b) => a + b, 0);
  if (total < 24) return null;
  const ranked = sp.months.map((n, i) => ({ m: i + 1, n })).sort((a, b) => b.n - a.n);
  const top = ranked.slice(0, 3).map((x) => monthName(x.m, lang));
  const low = ranked.slice(-2).map((x) => monthName(x.m, lang));
  const name = lang === 'zh' ? sp.names.zh : 'the ' + sp.names.en;
  return lang === 'zh'
    ? `${name}的逐月观测记录：全年共 ${total} 条，记录最多的月份是 ${top.join('、')}，最少的是 ${low.join('、')}。观测量反映的是人们在什么时候最容易看到它，不等于种群数量。`
    : `Monthly observation records for ${name}: ${total} in total; the busiest months are ${top.join(', ')} and the quietest are ${low.join(', ')}. Counts show when people most often see the bird, not its population size.`;
}

function migrationTexts(sp: Species, lang: Locale): { text: string; source: string }[] {
  const zh = lang === 'zh';
  const name = zh ? sp.names.zh : 'the ' + sp.names.en;
  return (sp.migration?.routes ?? []).map((r) => {
    const stops = r.route.map((p) => `${monthName(p.month, lang)} ${coord(p.lat, p.lng)}`).join(zh ? ' → ' : ' → ');
    const winter = r.route.filter((p) => [12, 1, 2].includes(p.month));
    const summer = r.route.filter((p) => [6, 7, 8].includes(p.month));
    const at = (pts: typeof winter) => (pts.length ? coord(pts[0].lat, pts[0].lng) : null);
    const w = at(winter);
    const s = at(summer);
    const text = zh
      ? `${name}的迁徙路线「${r.flyway.zh}」${r.primary ? '（主路线）' : '（支线）'}：${stops}。` +
        `${w ? `越冬地大约在 ${w}。` : ''}${s ? `夏季繁殖地大约在 ${s}。` : ''}${r.inferred ? '这条路线由逐月观测中心推算，仅作示意。' : ''}依据：${r.source}`
      : `Migration route of ${name}, "${r.flyway.en}" ${r.primary ? '(main route)' : '(branch)'}: ${stops}. ` +
        `${w ? `It winters around ${w}. ` : ''}${s ? `It breeds in summer around ${s}. ` : ''}${r.inferred ? 'This route is inferred from monthly observation centres and is only indicative. ' : ''}Basis: ${r.source}`;
    return { text, source: r.source };
  });
}

/** 把一个物种切成中英文段落 */
export function passagesOf(sp: Species): Passage[] {
  const out: Passage[] = [];
  const gbif = 'https://www.gbif.org/species/' + sp.gbifKey;
  for (const lang of ['zh', 'en'] as const) {
    const title = `${lang === 'zh' ? sp.names.zh : sp.names.en} ${sp.names.la}`;
    let n = 0;
    const push = (kind: PassageKind, text: string, source: Passage['source']) =>
      out.push({ id: `${sp.id}#${lang}-${++n}`, speciesId: sp.id, lang, kind, title, text, source });
    const wiki = { name: lang === 'zh' ? '维基百科' : 'Wikipedia', url: sp.wiki[lang] ?? gbif };
    for (const c of chunkText(sp.description[lang], lang)) push('intro', c, wiki);
    push('profile', profileText(sp, lang), { name: lang === 'zh' ? 'GBIF · IUCN 红色名录' : 'GBIF · IUCN Red List', url: gbif });
    for (const m of migrationTexts(sp, lang)) push('migration', m.text, { name: lang === 'zh' ? '羽迹迁徙航线整理' : 'AvianAtlas route notes', url: gbif });
    const season = seasonText(sp, lang);
    if (season) push('season', season, { name: lang === 'zh' ? 'GBIF 逐月观测' : 'GBIF monthly records', url: gbif });
  }
  return out;
}

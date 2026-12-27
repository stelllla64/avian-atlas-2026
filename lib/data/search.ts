import { z } from 'zod';
import { primaryRoute, type IndexEntry, type IucnCode, type Locale, type Realm, type Species } from './schema';
import { DIETS, HABITATS, IUCN_CODES, REALMS } from './schema';
import { DIET_LABELS, HABITAT_LABELS, IUCN_LABELS, REALM_LABELS, THREATENED } from './labels';
import { cellCenter } from './geo';
import { birdNameText } from '@/lib/i18n/birdName';

/* ───────────── 动作（问答 → 地图）的统一结构 ───────────── */

const id = z.string().regex(/^[a-z]+(-[a-z]+)+$/);

export const ACTION_ARGS = {
  highlightSpecies: z.object({ id }),
  flyTo: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    zoom: z.number().min(1).max(8).optional(),
  }),
  playMigration: z.object({ id }),
  setFilter: z.object({
    iucn: z.array(z.enum(IUCN_CODES)).optional(),
    realms: z.array(z.enum(REALMS)).optional(),
    families: z.array(z.string()).optional(),
    migratory: z.boolean().nullable().optional(),
    keyword: z.string().optional(),
  }),
  openSpecies: z.object({ id }),
  switchView: z.object({ view: z.enum(['2d', '3d']) }),
  compareSpecies: z.object({ ids: z.array(id).min(2).max(4) }),
} as const;

export const ChatActionSchema = z.discriminatedUnion('name', [
  z.object({ name: z.literal('highlightSpecies'), args: ACTION_ARGS.highlightSpecies }),
  z.object({ name: z.literal('flyTo'), args: ACTION_ARGS.flyTo }),
  z.object({ name: z.literal('playMigration'), args: ACTION_ARGS.playMigration }),
  z.object({ name: z.literal('setFilter'), args: ACTION_ARGS.setFilter }),
  z.object({ name: z.literal('openSpecies'), args: ACTION_ARGS.openSpecies }),
  z.object({ name: z.literal('switchView'), args: ACTION_ARGS.switchView }),
  z.object({ name: z.literal('compareSpecies'), args: ACTION_ARGS.compareSpecies }),
]);
export type ChatAction = z.infer<typeof ChatActionSchema>;
export type ActionName = ChatAction['name'];

export const ChatAnswerSchema = z.object({
  mode: z.enum(['local', 'llm']),
  content: z.string(),
  speciesIds: z.array(z.string()),
  actions: z.array(ChatActionSchema),
});
export type ChatResponse = z.infer<typeof ChatAnswerSchema>;
export type ChatAnswer = Omit<ChatResponse, 'mode'>;

/* ───────────── 结构化检索 ───────────── */

export const CriteriaSchema = z.object({
  keyword: z.string().optional(),
  iucn: z.array(z.enum(IUCN_CODES)).optional(),
  realms: z.array(z.enum(REALMS)).optional(),
  habitat: z.array(z.enum(HABITATS)).optional(),
  diet: z.array(z.enum(DIETS)).optional(),
  families: z.array(z.string()).optional(),
  migratory: z.boolean().optional(),
  sort: z.enum(['size-desc', 'size-asc']).optional(),
});
export type Criteria = z.infer<typeof CriteriaSchema>;

const SEVERITY: IucnCode[] = ['NE', 'DD', 'LC', 'NT', 'VU', 'EN', 'CR', 'EW', 'EX'];

function hasCriteria(c: Criteria): boolean {
  return Boolean(
    c.keyword || c.iucn?.length || c.realms?.length || c.habitat?.length || c.diet?.length ||
      c.families?.length || c.migratory !== undefined || c.sort,
  );
}

function keywordHit(e: IndexEntry, kw: string): boolean {
  const k = kw.toLowerCase();
  return [e.names.zh, e.names.en, e.names.la, e.family.zh, e.family.en, e.family.la, e.order.zh, e.order.en, e.order.la]
    .some((s) => s.toLowerCase().includes(k));
}

/** 按条件筛选物种；精选物种优先，其次按受威胁程度 */
export function querySpecies(entries: IndexEntry[], c: Criteria): IndexEntry[] {
  const list = entries.filter((e) => {
    if (c.iucn?.length && !c.iucn.includes(e.iucn)) return false;
    if (c.realms?.length && !c.realms.some((r) => e.realms.includes(r))) return false;
    if (c.habitat?.length && !c.habitat.some((h) => e.habitat.includes(h))) return false;
    if (c.diet?.length && !c.diet.some((d) => e.diet.includes(d))) return false;
    if (c.families?.length && !c.families.includes(e.family.zh)) return false;
    if (c.migratory !== undefined && e.migratory !== c.migratory) return false;
    if (c.keyword && !c.keyword.split(/\s+/).filter(Boolean).every((k) => keywordHit(e, k))) return false;
    return true;
  });
  if (c.sort === 'size-desc') return list.sort((a, b) => b.sizeCm - a.sizeCm);
  if (c.sort === 'size-asc') return list.sort((a, b) => a.sizeCm - b.sizeCm);
  return list.sort(
    (a, b) =>
      Number(b.featured) - Number(a.featured) ||
      SEVERITY.indexOf(b.iucn) - SEVERITY.indexOf(a.iucn) ||
      b.cellCount - a.cellCount,
  );
}
/* ───────────── 自然语言解析 ───────────── */

export type SpeciesLoader = (id: string) => Promise<Species | null>;
type Span = { start: number; end: number; id: string };

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function enPattern(name: string): RegExp {
  const body = escapeRe(name.toLowerCase()).replace(/[-\s]+/g, '[-\\s]?');
  return new RegExp('(?<![a-z])' + body + '(?:s|es)?(?![a-z])', 'gi');
}

/** “哪种 + 鸟名”中的鸟名可能是多个物种共用的后缀，不应当作点名。 */
function groupKeyword(text: string, entries: IndexEntry[]) {
  const group = text.match(/(?:哪一?种|哪些|什么种类的?)\s*([\u3400-\u9fff]+)/)?.[1];
  if (!group) return undefined;
  return entries.map((e) => e.names.zh)
    .filter((word) => group.startsWith(word) && entries.some((other) => other.names.zh !== word && other.names.zh.endsWith(word)))
    .sort((a, b) => b.length - a.length)[0];
}

/** 找出文本中提到的物种（中文名 / 英文名 / 拉丁名），取最长且不重叠的命中 */
export function findSpeciesMentions(text: string, entries: IndexEntry[]): Span[] {
  const hits: Span[] = [];
  for (const e of entries) {
    const zh = e.names.zh;
    for (let i = text.indexOf(zh); i >= 0; i = text.indexOf(zh, i + 1)) {
      hits.push({ start: i, end: i + zh.length, id: e.id });
    }
    for (const n of [e.names.en, e.names.la]) {
      for (const m of text.matchAll(enPattern(n))) {
        hits.push({ start: m.index, end: m.index + m[0].length, id: e.id });
      }
    }
  }
  hits.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
  const picked: Span[] = [];
  for (const h of hits) {
    if (picked.some((p) => h.start < p.end && p.start < h.end)) continue;
    picked.push(h);
  }
  const group = groupKeyword(text, entries);
  return picked
    .filter((h) => !group || text.slice(h.start, h.end) !== group || !/(?:哪一?种|哪些|什么种类的?)\s*$/.test(text.slice(0, h.start)))
    .sort((a, b) => a.start - b.start);
}

/** 在文本中查找词条；命中后用空格抹掉，避免短词重复命中 */
function take(state: { text: string }, word: string): boolean {
  if (!word) return false;
  if (/^[\x00-\x7f]+$/.test(word)) {
    const re = enPattern(word);
    if (!re.test(state.text)) return false;
    state.text = state.text.replace(enPattern(word), ' ');
    return true;
  }
  if (!state.text.includes(word)) return false;
  state.text = state.text.split(word).join(' ');
  return true;
}

function byLength<T>(pairs: [string, T][]): [string, T][] {
  return pairs.sort((a, b) => b[0].length - a[0].length);
}

function collect<T>(state: { text: string }, pairs: [string, T | T[]][]): T[] {
  const out = new Set<T>();
  for (const [word, v] of byLength(pairs)) {
    if (take(state, word)) for (const x of Array.isArray(v) ? v : [v]) out.add(x);
  }
  return [...out];
}

const REALM_ALIASES: [string, Realm | Realm[]][] = [
  ['撒哈拉以南', 'AT'], ['非洲', 'AT'], ['africa', 'AT'],
  ['东南亚', 'IM'], ['南亚', 'IM'], ['印度', 'IM'], ['southeast asia', 'IM'], ['india', 'IM'],
  ['中国', ['PA', 'IM']], ['亚洲', ['PA', 'IM']], ['china', ['PA', 'IM']], ['asia', ['PA', 'IM']],
  ['欧洲', 'PA'], ['europe', 'PA'], ['西伯利亚', 'PA'], ['日本', 'PA'], ['japan', 'PA'],
  ['北美', 'NA'], ['north america', 'NA'], ['美国', 'NA'], ['加拿大', 'NA'],
  ['南美', 'NT'], ['拉丁美洲', 'NT'], ['中美洲', 'NT'], ['south america', 'NT'], ['latin america', 'NT'],
  ['澳洲', 'AU'], ['澳大利亚', 'AU'], ['新西兰', 'AU'], ['australia', 'AU'], ['new zealand', 'AU'],
  ['大洋洲', 'OC'], ['太平洋岛屿', 'OC'], ['oceania', 'OC'],
  ['南极', 'AN'], ['antarctic', 'AN'], ['antarctica', 'AN'],
];

const HABITAT_ALIASES: [string, string][] = [
  ['沼泽', 'wetland'], ['水鸟', 'wetland'], ['marsh', 'wetland'],
  ['海边', 'coast'], ['海鸟', 'coast'], ['seabird', 'coast'],
  ['海洋', 'ocean'], ['sea', 'ocean'],
  ['城市', 'urban'], ['公园', 'urban'], ['city', 'urban'], ['cities', 'urban'],
  ['树林', 'forest'], ['woodland', 'forest'], ['沙漠', 'desert'],
];

const DIET_ALIASES: [string, string][] = [
  ['吃鱼', 'fish'], ['食鱼', 'fish'], ['吃虫', 'insects'], ['食虫', 'insects'],
  ['猛禽', 'vertebrates'], ['肉食', 'vertebrates'], ['raptor', 'vertebrates'], ['birds of prey', 'vertebrates'],
];

const FAMILY_STOP = new Set(['allies', 'world', 'new', 'old', 'african', 'birds', 'and']);

function familyAliases(entries: IndexEntry[]): [string, string][] {
  const out: [string, string][] = [];
  const seen = new Set<string>();
  for (const e of entries) {
    const f = e.family.zh;
    if (seen.has(f)) continue;
    seen.add(f);
    out.push([f, f]);
    const short = f.endsWith('科') ? f.slice(0, -1) : f;
    if (short !== f && short.length >= 2) out.push([short, f]);
    for (const w of e.family.en.toLowerCase().split(/[^a-z]+/)) {
      if (w.length < 4 || FAMILY_STOP.has(w)) continue;
      out.push([w.replace(/s$/, ''), f]);
    }
  }
  const raptors = entries.find((e) => e.family.la === 'Accipitridae')?.family.zh;
  if (raptors) out.push(['老鹰', raptors], ['鹰类', raptors]);
  const owls = entries.find((e) => e.family.la === 'Strigidae')?.family.zh;
  if (owls) out.push(['猫头鹰', owls], ['owl', owls]);
  return out;
}

/** 把问题解析为结构化检索条件（先抹掉物种名，避免「白鹭」被当成栖息地等） */
export function parseCriteria(text: string, entries: IndexEntry[]): Criteria {
  let masked = text;
  for (const s of findSpeciesMentions(text, entries)) {
    masked = masked.slice(0, s.start) + ' '.repeat(s.end - s.start) + masked.slice(s.end);
  }
  const state = { text: masked.toLowerCase() };
  const c: Criteria = {};
  const group = groupKeyword(text, entries);
  if (group) {
    c.keyword = group;
    take(state, group);
  }

  const iucnPairs: [string, IucnCode | IucnCode[]][] = [
    ['受威胁', THREATENED], ['珍稀', THREATENED], ['threatened', THREATENED], ['at risk', THREATENED],
  ];
  for (const code of IUCN_CODES) {
    iucnPairs.push([IUCN_LABELS[code].zh, code], [IUCN_LABELS[code].en.toLowerCase(), code]);
  }
  // 「受威胁」需要排在标签之后匹配，否则「近危」里的字不会冲突，但长度排序已足够
  const iucn = collect(state, iucnPairs);
  if (iucn.length) c.iucn = iucn;

  const realmPairs: [string, Realm | Realm[]][] = [...REALM_ALIASES];
  for (const r of REALMS) realmPairs.push([REALM_LABELS[r].zh, r], [REALM_LABELS[r].en.toLowerCase(), r]);
  const realms = collect(state, realmPairs);
  if (realms.length) c.realms = realms;

  const habPairs: [string, (typeof HABITATS)[number]][] = [];
  for (const h of HABITATS) habPairs.push([HABITAT_LABELS[h].zh, h], [HABITAT_LABELS[h].en.toLowerCase(), h]);
  for (const [w, h] of HABITAT_ALIASES) habPairs.push([w, h as (typeof HABITATS)[number]]);
  const habitat = collect(state, habPairs);
  if (habitat.length) c.habitat = habitat;

  const dietPairs: [string, (typeof DIETS)[number]][] = [];
  for (const d of DIETS) dietPairs.push([DIET_LABELS[d].zh, d], [DIET_LABELS[d].en.toLowerCase(), d]);
  for (const [w, d] of DIET_ALIASES) dietPairs.push([w, d as (typeof DIETS)[number]]);
  const diet = collect(state, dietPairs);
  if (diet.length) c.diet = diet;

  if (collect(state, [['留鸟', true], ['resident', true], ['non-migratory', true]]).length) c.migratory = false;
  else if (collect(state, [['候鸟', true], ['迁徙', true], ['迁飞', true], ['migratory', true], ['migrant', true], ['migrating', true]]).length) c.migratory = true;

  const families = collect(state, familyAliases(entries));
  if (families.length) c.families = families;

  if (/最大|最长|体型大|largest|biggest/.test(state.text)) c.sort = 'size-desc';
  else if (/最小|最短|体型小|smallest|tiniest/.test(state.text)) c.sort = 'size-asc';
  return c;
}
/* ───────────── 本地问答 ───────────── */

const WINTER = [12, 1, 2];
const SUMMER = [6, 7, 8];

function realmText(e: IndexEntry, locale: Locale): string {
  return e.realms.map((r) => REALM_LABELS[r][locale]).join(locale === 'zh' ? '、' : ', ');
}

function habitatText(e: IndexEntry, locale: Locale): string {
  return e.habitat.map((h) => HABITAT_LABELS[h]?.[locale] ?? h).join(locale === 'zh' ? '、' : ', ');
}

function profile(e: IndexEntry, locale: Locale): string {
  const iucn = IUCN_LABELS[e.iucn][locale];
  return locale === 'zh'
    ? `${birdNameText(e.names, locale)}：体长约 ${e.sizeCm} 厘米，${iucn}，分布于${realmText(e, locale)}，栖息于${habitatText(e, locale)}，${e.migratory ? '候鸟' : '留鸟'}。`
    : `${birdNameText(e.names, locale)}: about ${e.sizeCm} cm, ${iucn}, found in ${realmText(e, locale)}, lives in ${habitatText(e, locale)}, ${e.migratory ? 'migratory' : 'resident'}.`;
}

/** 某个季节最可能出现的位置：航线点均值 → 月度最强格 → 分布中心 */
function seasonPlace(sp: Species | null, e: IndexEntry, months: number[]): { lat: number; lng: number; from: 'route' | 'monthly' | 'centroid' } {
  const pts = primaryRoute(sp)?.route.filter((p) => months.includes(p.month)) ?? [];
  if (pts.length) {
    return {
      lat: pts.reduce((a, p) => a + p.lat, 0) / pts.length,
      lng: pts.reduce((a, p) => a + p.lng, 0) / pts.length,
      from: 'route',
    };
  }
  let best: [string, number] | null = null;
  for (const m of months) {
    for (const cell of sp?.monthly?.[String(m)] ?? []) if (!best || cell[1] > best[1]) best = cell;
  }
  if (best) {
    const [lat, lng] = cellCenter(best[0]);
    return { lat, lng, from: 'monthly' };
  }
  return { lat: e.centroid[0], lng: e.centroid[1], from: 'centroid' };
}

const fix = (n: number) => Math.round(n * 10) / 10;

function criteriaText(c: Criteria, locale: Locale): string {
  const sep = locale === 'zh' ? '、' : ', ';
  const parts: string[] = [];
  if (c.keyword) parts.push(c.keyword);
  if (c.realms?.length) parts.push(c.realms.map((r) => REALM_LABELS[r][locale]).join(sep));
  if (c.iucn?.length) parts.push(c.iucn.map((i) => IUCN_LABELS[i][locale]).join(sep));
  if (c.habitat?.length) parts.push(c.habitat.map((h) => HABITAT_LABELS[h][locale]).join(sep));
  if (c.diet?.length) parts.push(c.diet.map((d) => DIET_LABELS[d][locale]).join(sep));
  if (c.families?.length) parts.push(c.families.join(sep));
  if (c.migratory !== undefined) parts.push(locale === 'zh' ? (c.migratory ? '候鸟' : '留鸟') : c.migratory ? 'migratory' : 'resident');
  return parts.join(locale === 'zh' ? ' · ' : ' · ');
}

export function hasAnyCriteria(c: Criteria): boolean {
  return hasCriteria(c);
}

/** 明确的收录核对只查名称索引，不让相似词或相似物种充当答案。 */
function inventoryName(text: string) {
  const q = text.trim().replace(/[？?。!.]+$/, '').trim();
  const name = q.match(/^(?:请问)?(?:你们|本站|羽迹)?(?:的?图鉴)?(?:里|中)?(?:是否)?(?:有没有|有无|有)?(?:收录了?|包含了?)(.+?)(?:吗|么|没有)?$/)?.[1]
    ?? q.match(/^(?:请问)?(?:你们|本站|羽迹)?(?:的?图鉴)?(?:里|中)?(?:是否)?(?:有没有|有无|有)(.+?)(?:吗|么|没有)?$/)?.[1]
    ?? q.match(/^(.+?)(?:在图鉴[里中]|收录了吗|被收录了?)(?:吗|么)?$/)?.[1]
    ?? q.match(/^(?:does (?:the )?atlas (?:include|have|list)|do you (?:have|list)|is there) (?:an? |the )?(.+?)(?: in (?:the )?atlas)?$/i)?.[1]
    ?? q.match(/^is (?:the )?(.+?) (?:listed )?in (?:the )?atlas$/i)?.[1];
  if (!name || /哪|几|多少|什么|怎么|的|候鸟|留鸟|濒危|极危|受威胁|科$|属$|记录|[\s,，、]and\s|how many|which|what/i.test(name)) return null;
  return name.replace(/[“”‘’「」"'《》]/g, '').trim();
}

/** 单一事实有结构化字段可查时，优先返回该字段，而不是一整篇简介。 */
export function structuredAnswer(question: string, entries: IndexEntry[], locale: Locale): ChatAnswer | null {
  const zh = locale === 'zh';
  const requested = inventoryName(question);
  if (requested) {
    const entry = entries.find((e) => Object.values(e.names).some((s) => s.toLowerCase() === requested.toLowerCase()));
    if (!entry && !querySpecies(entries, { keyword: requested }).length) {
      return {
        content: zh
          ? '图鉴的 ' + entries.length + ' 种鸟里未找到这个名称。请核对中文名、英文名或学名；未收录不代表该物种不存在。'
          : 'No matching name among the ' + entries.length + ' atlas species. Try a common or scientific name. This does not imply the species does not exist.',
        speciesIds: [], actions: [],
      };
    }
    if (entry) return {
      content: (zh ? '已收录：' : 'Listed in the atlas: ') + birdNameText(entry.names, locale) + (zh ? '。' : '.'),
      speciesIds: [entry.id], actions: [],
    };
  }
  const ids = new Set(findSpeciesMentions(question, entries).map((s) => s.id));
  if (ids.size !== 1 || /为什么|原因|比较|对比|地图|播放|高亮|迁徙|why|compare|show|map|play|migrat/i.test(question)) return null;
  const entry = entries.find((e) => ids.has(e.id))!;
  const facts: string[] = [];
  if (/(?:哪个?|什么|哪个分类|何)科|科名|科属|\bfamily\b/i.test(question)) {
    facts.push(zh ? '所属科：' + entry.family.zh + '（' + entry.family.la + '）' : 'Family: ' + entry.family.en + ' (' + entry.family.la + ')');
  }
  if (/(?:哪个?|什么|何)属|属名|科属|\bgenus\b/i.test(question)) {
    facts.push((zh ? '属名：' : 'Genus: ') + entry.names.la.split(' ')[0]);
  }
  if (/食性|食物|吃什么|吃啥|以什么为食|\bdiet\b|\beats?\b|feed on/i.test(question)) {
    facts.push((zh ? '食性：' : 'Diet: ') + entry.diet.map((d) => DIET_LABELS[d][locale]).join(zh ? '、' : ', '));
  }
  if (/保护等级|濒危等级|受威胁等级|保护现状|IUCN|conservation status/i.test(question)) {
    facts.push('IUCN' + (zh ? '：' : ': ') + IUCN_LABELS[entry.iucn][locale] + ' (' + entry.iucn + ')');
  }
  if (!facts.length) return null;
  return {
    content: birdNameText(entry.names, locale) + ' · ' + facts.join(zh ? '；' : '; ') + (zh ? '。' : '.'),
    speciesIds: [entry.id], actions: [],
  };
}

/** 不依赖大模型的规则问答：识别比较、迁徙、季节位置、条件筛选与单种介绍 */
export async function answerLocal(
  question: string,
  entries: IndexEntry[],
  locale: Locale,
  getSpecies?: SpeciesLoader,
  /** brief：单种介绍时不附整段简介，由调用方另外附上带编号的引用段落 */
  opts: { brief?: boolean } = {},
): Promise<ChatAnswer> {
  const zh = locale === 'zh';
  const q = question.trim();
  const lower = q.toLowerCase();
  const byId = new Map(entries.map((e) => [e.id, e]));
  const mentioned = [...new Set(findSpeciesMentions(q, entries).map((s) => s.id))]
    .map((i) => byId.get(i))
    .filter((e): e is IndexEntry => Boolean(e));
  const load = async (i: string) => (getSpecies ? getSpecies(i).catch(() => null) : null);

  const direct = structuredAnswer(question, entries, locale);
  if (direct) return direct;
  // 0. 切换 2D / 3D 视图
  const to3d = /3d|三维|地球|globe/.test(lower);
  const to2d = /2d|二维|平面|flat/.test(lower);
  if (!mentioned.length && (to3d || to2d) && /切换|换成|换到|打开|显示|switch|show|open|change/.test(lower)) {
    return {
      content: zh ? `点击下方按钮可切换到${to3d ? ' 3D 地球' : ' 2D 地图'}视图。` : `Use the button below to switch to the ${to3d ? '3D globe' : '2D map'} view.`,
      speciesIds: [],
      actions: [{ name: 'switchView', args: { view: to3d ? '3d' : '2d' } }],
    };
  }

  // 1. 比较
  if (/比较|对比|区别|不同|compare|\bvs\.?\b|versus|difference/.test(lower) && mentioned.length >= 2) {
    const list = mentioned.slice(0, 4);
    const head = zh ? `对比 ${list.length} 种鸟：` : `Comparing ${list.length} birds:`;
    const big = [...list].sort((a, b) => b.sizeCm - a.sizeCm)[0];
    const tail = zh
      ? `其中体型最大的是${birdNameText(big.names, locale)}。`
      : `The largest is the ${birdNameText(big.names, locale)}.`;
    return {
      content: [head, ...list.map((e) => '· ' + profile(e, locale)), tail].join('\n'),
      speciesIds: list.map((e) => e.id),
      actions: [{ name: 'compareSpecies', args: { ids: list.map((e) => e.id) } }],
    };
  }

  const one = mentioned[0];

  // 2. 迁徙
  if (one && /播放|迁徙路线|迁徙|迁飞|航线|play|migrat|route/.test(lower)) {
    const sp = await load(one.id);
    const name = birdNameText(one.names, locale);
    const route = primaryRoute(sp)?.route;
    const n = sp?.migration?.routes.length ?? 0;
    if (route?.length) {
      const start = route[0];
      return {
        content: zh
          ? `可在地图上播放${name}的迁徙路线：共 ${route.length} 个停歇点，从 ${start.month} 月出发。${n > 1 ? `这种鸟共有 ${n} 条主要迁徙路线，地图上一并画出。` : ''}地图会按月份推进。`
          : `Play the migration of the ${name}: ${route.length} waypoints, starting in month ${start.month}. ${n > 1 ? ` It has ${n} major routes, all drawn on the map.` : ''} The map steps through the months.`,
        speciesIds: [one.id],
        actions: [
          { name: 'highlightSpecies', args: { id: one.id } },
          { name: 'flyTo', args: { lat: fix(start.lat), lng: fix(start.lng), zoom: 3 } },
          { name: 'playMigration', args: { id: one.id } },
        ],
      };
    }
    return {
      content: zh
        ? `${name}${one.migratory ? '是候鸟，但图鉴里暂时没有它的迁徙航线数据' : '是留鸟，没有长距离迁徙'}。可以在地图上查看它的分布。`
        : `The ${name} ${one.migratory ? 'is migratory, but no route data is available yet' : 'is a resident bird and does not migrate far'}. You can view its range on the map.`,
      speciesIds: [one.id],
      actions: [
        { name: 'highlightSpecies', args: { id: one.id } },
        { name: 'flyTo', args: { lat: fix(one.centroid[0]), lng: fix(one.centroid[1]), zoom: 3 } },
      ],
    };
  }

  // 3. 季节位置
  const winter = /冬天|冬季|越冬|过冬|winter/.test(lower);
  const summer = /夏天|夏季|繁殖|summer|breed/.test(lower);
  if (one && (winter || summer)) {
    const sp = await load(one.id);
    const place = seasonPlace(sp, one, winter ? WINTER : SUMMER);
    const name = birdNameText(one.names, locale);
    const season = zh ? (winter ? '冬季' : '夏季') : winter ? 'winter' : 'summer';
    const coord = `${fix(place.lat)}°, ${fix(place.lng)}°`;
    const how = {
      route: zh ? '根据迁徙航线' : 'from its migration route',
      monthly: zh ? '根据该季节的观测记录' : 'from seasonal observation records',
      centroid: zh ? '暂无季节数据，这里给出全年分布中心' : 'no seasonal data, showing the centre of its year-round range',
    }[place.from];
    const resident = !one.migratory;
    return {
      content: zh
        ? `${name} ${season}主要出现在约 ${coord} 一带（${how}）。${resident ? '它是留鸟，全年大致待在同一区域。' : ''}`
        : `In ${season} the ${name} is mostly around ${coord} (${how}).${resident ? ' It is a resident bird and stays in roughly the same area all year.' : ''}`,
      speciesIds: [one.id],
      actions: [
        { name: 'highlightSpecies', args: { id: one.id } },
        { name: 'flyTo', args: { lat: fix(place.lat), lng: fix(place.lng), zoom: 4 } },
      ],
    };
  }

  // 4. 单种介绍
  if (one) {
    const sp = await load(one.id);
    const desc = opts.brief ? undefined : sp?.description[locale];
    return {
      content: [profile(one, locale), desc].filter(Boolean).join('\n'),
      speciesIds: mentioned.slice(0, 4).map((e) => e.id),
      actions: [
        { name: 'highlightSpecies', args: { id: one.id } },
        { name: 'flyTo', args: { lat: fix(one.centroid[0]), lng: fix(one.centroid[1]), zoom: 3 } },
      ],
    };
  }

  // 5. 条件筛选
  const c = parseCriteria(q, entries);
  if (hasCriteria(c)) {
    const all = querySpecies(entries, c);
    const top = all.slice(0, 8);
    const label = criteriaText(c, locale);
    const filter: Extract<ChatAction, { name: 'setFilter' }>['args'] = {};
    if (c.iucn?.length) filter.iucn = c.iucn;
    if (c.realms?.length) filter.realms = c.realms;
    if (c.families?.length) filter.families = c.families;
    if (c.migratory !== undefined) filter.migratory = c.migratory;
    const actions: ChatAction[] = Object.keys(filter).length ? [{ name: 'setFilter', args: filter }] : [];
    if (!all.length) {
      return {
        content: zh
          ? `图鉴收录的 ${entries.length} 种鸟里，没有找到符合「${label}」的。可以放宽一些条件再试试。`
          : `None of the ${entries.length} birds in the atlas match "${label}". Try loosening the conditions.`,
        speciesIds: [],
        actions: [],
      };
    }
    const names = top.map((e) => birdNameText(e.names, locale)).join(zh ? '、' : ', ');
    return {
      content: zh
        ? `符合「${label}」的有 ${all.length} 种${all.length > top.length ? `，先列出 ${top.length} 种` : ''}：${names}。`
        : `${all.length} birds match "${label}"${all.length > top.length ? `; here are ${top.length}` : ''}: ${names}.`,
      speciesIds: top.map((e) => e.id),
      actions,
    };
  }

  // 6. 兜底：关键词
  const words = lower.split(/[\s,，。？?！!、]+/).filter((w) => w.length >= 2);
  const found = words.flatMap((w) => querySpecies(entries, { keyword: w })).filter((e, i, a) => a.indexOf(e) === i).slice(0, 6);
  if (found.length) {
    return {
      content: zh
        ? `没有完全听懂，按关键词找到这些鸟：${found.map((e) => birdNameText(e.names, locale)).join('、')}。`
        : `I didn't fully understand, but these birds match your keywords: ${found.map((e) => birdNameText(e.names, locale)).join(', ')}.`,
      speciesIds: found.map((e) => e.id),
      actions: [],
    };
  }
  return {
    content: zh
      ? '暂时没找到相关的鸟。可以试试问某种鸟的名字、地区（如「非洲」）、保护等级（如「极危」）或栖息地（如「湿地」）。'
      : 'No matching birds yet. Try a bird name, a region (e.g. "Africa"), a status (e.g. "endangered") or a habitat (e.g. "wetland").',
    speciesIds: [],
    actions: [],
  };
}

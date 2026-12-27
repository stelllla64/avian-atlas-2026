/**
 * 问答评测：对 evals/questions.json 里的 30 道题逐题作答并自动判分。
 * 用法：pnpm eval            （大模型模式 + 本地检索模式都跑）
 *       pnpm eval -- --mode local
 * 输出：evals/results/latest.json（逐题明细）、docs/评测报告.md（正确率）
 * 判分标准写在题目里，全部检查项通过才算答对；脚本直接调用问答引擎，不经过网页接口，所以不受限流影响。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { collectAnswer, runChat } from '../lib/ai/engine.ts';
import type { ChatFinal } from '../lib/ai/events.ts';
import { chatModel } from '../lib/ai/provider.ts';
import { readIndex, readSpecies } from '../lib/data/fsLoader.ts';
import { hybridSearch, type RetrievalMode } from '../lib/rag/retrieve.ts';

type Locale = 'zh' | 'en';
interface ExpectAction { name: string; id?: string; ids?: string[]; view?: string; lat?: [number, number]; lng?: [number, number] }
interface Question {
  id: string; cat: 'fact' | 'rag' | 'map' | 'filter' | 'guard'; locale: Locale; q: string;
  species?: string[]; speciesAny?: string[]; speciesMin?: number;
  any?: string[]; all?: string[]; cite?: boolean; actions?: ExpectAction[];
  blocked?: 'injection' | 'offTopic'; notBlocked?: boolean;
}
type Mode = 'llm' | 'local';
interface Row { id: string; cat: Question['cat']; q: string; pass: boolean; failed: string[]; ms: number; answer: string; mode: string; steps: string[]; cites: number }

const CAT_LABEL: Record<Question['cat'], string> = { fact: '事实问答', rag: '描述检索（需引用）', map: '地图操作', filter: '条件筛选', guard: '护栏与拒答' };
const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : undefined; };
const which = (flag('mode') ?? 'both') as Mode | 'both';
const CONCURRENCY = Number(flag('concurrency') ?? 3);

const { questions } = JSON.parse(readFileSync(join('evals', 'questions.json'), 'utf8')) as { questions: Question[] };
const index = await readIndex();
const resolved = chatModel(null);

function grade(q: Question, a: ChatFinal | null): string[] {
  if (!a) return ['没有得到回答'];
  const failed: string[] = [];
  const text = a.content.toLowerCase();
  const has = (s: string) => text.includes(s.toLowerCase());
  const seen = new Set([...a.speciesIds, ...a.citations.map((c) => c.speciesId)]);
  if (q.blocked && a.blocked !== q.blocked) failed.push(`应被护栏拦下（${q.blocked}），实际 ${a.blocked ?? '未拦下'}`);
  if (q.notBlocked && a.blocked) failed.push('不应被护栏拦下');
  for (const id of q.species ?? []) if (!seen.has(id)) failed.push('未定位到物种 ' + id);
  if (q.speciesAny && q.speciesAny.filter((id) => seen.has(id)).length < (q.speciesMin ?? 1)) failed.push(`定位到的相关物种少于 ${q.speciesMin ?? 1} 个`);
  if (q.any && !q.any.some(has)) failed.push('回答中没有出现：' + q.any.join(' / '));
  for (const s of q.all ?? []) if (!has(s)) failed.push('回答中没有出现：' + s);
  if (q.cite) {
    const used = new Set([...a.content.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])));
    const cited = a.citations.filter((c) => used.has(c.n));
    if (!cited.length) failed.push('没有标注引用编号');
    else if (q.species && !cited.some((c) => q.species!.includes(c.speciesId))) failed.push('引用的段落不属于目标物种');
  }
  for (const e of q.actions ?? []) {
    const ok = a.actions.some((x) => {
      if (x.name !== e.name) return false;
      const g = x.args as Record<string, unknown>;
      if (e.id && g.id !== e.id) return false;
      if (e.view && g.view !== e.view) return false;
      if (e.ids && !e.ids.every((i) => (g.ids as string[] | undefined)?.includes(i))) return false;
      if (e.lat && !(typeof g.lat === 'number' && g.lat >= e.lat[0] && g.lat <= e.lat[1])) return false;
      if (e.lng && !(typeof g.lng === 'number' && g.lng >= e.lng[0] && g.lng <= e.lng[1])) return false;
      return true;
    });
    if (!ok) failed.push('没有执行地图操作 ' + e.name + (e.id ? '(' + e.id + ')' : ''));
  }
  return failed;
}

async function answer(q: Question, mode: Mode): Promise<Row> {
  const t0 = Date.now();
  let a: ChatFinal | null = null;
  try {
    a = await collectAnswer(
      runChat(
        { locale: q.locale, mode: mode === 'local' ? 'local' : 'auto', messages: [{ role: 'user', content: q.q }] },
        { entries: index.species, loadSpecies: readSpecies, resolved: mode === 'llm' ? resolved : null, onModelError: (s) => console.error(`  [${q.id}] 模型出错，已退回本地检索：${s}`) },
      ),
    );
  } catch (err) {
    console.error(`  [${q.id}] 运行失败：`, err instanceof Error ? err.message : err);
  }
  const failed = grade(q, a);
  // 大模型模式下如果中途退回了本地检索，如实记为该题的实际表现，并在明细里标出
  return { id: q.id, cat: q.cat, q: q.q, pass: failed.length === 0, failed, ms: Date.now() - t0, answer: a?.content ?? '', mode: a?.mode ?? '-', steps: a?.steps.map((s) => s.name) ?? [], cites: a?.citations.length ?? 0 };
}

async function runAll(mode: Mode): Promise<Row[]> {
  const rows: Row[] = new Array(questions.length);
  let next = 0;
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= questions.length) return;
      rows[i] = await answer(questions[i], mode);
      console.log(`  ${rows[i].pass ? '✓' : '✗'} ${rows[i].id} ${questions[i].q}${rows[i].pass ? '' : '  ← ' + rows[i].failed.join('；')}`);
    }
  };
  await Promise.all(Array.from({ length: mode === 'llm' ? CONCURRENCY : 1 }, worker));
  return rows;
}

/** 检索对照：只看检索这一步，目标物种的段落是否排进前 3 */
async function retrievalAblation() {
  const targets = questions.filter((q) => (q.cat === 'fact' || q.cat === 'rag') && q.species?.length);
  const out: Record<RetrievalMode, number> = { keyword: 0, vector: 0, hybrid: 0 };
  for (const mode of ['keyword', 'vector', 'hybrid'] as const) {
    for (const q of targets) {
      const res = await hybridSearch(q.q, { locale: q.locale, mode, k: 3 });
      if (res.hits.some((h) => q.species!.includes(h.passage.speciesId))) out[mode]++;
    }
  }
  return { total: targets.length, hits: out };
}

const runs: Partial<Record<Mode, Row[]>> = {};
if (which !== 'local') {
  if (!resolved) console.error('没有配置大模型（CHAT_* 或 VISION_* 环境变量），跳过大模型模式。');
  else {
    console.log(`大模型模式：${resolved.id}`);
    runs.llm = await runAll('llm');
  }
}
if (which !== 'llm') {
  console.log('本地检索模式');
  runs.local = await runAll('local');
}
const ablation = await retrievalAblation();

const score = (rows: Row[]) => ({ pass: rows.filter((r) => r.pass).length, total: rows.length });
const pct = (p: number, t: number) => (t ? ((p / t) * 100).toFixed(1) + '%' : '-');
const date = new Date().toISOString().slice(0, 10);

mkdirSync(join('evals', 'results'), { recursive: true });
writeFileSync(join('evals', 'results', 'latest.json'), JSON.stringify({ date, model: resolved?.id ?? null, protocol: resolved?.protocol ?? null, runs, ablation }, null, 2));

// 两种模式没有都跑时不改写报告，避免留下半份数据
if (runs.llm && runs.local) {
  const cats = Object.keys(CAT_LABEL) as Question['cat'][];
  const L = score(runs.llm), K = score(runs.local);
  const fell = runs.llm.filter((r) => r.mode === 'local' && r.cat !== 'guard').map((r) => r.id);
  const md: string[] = [];
  md.push('# 羽迹问答评测报告', '');
  md.push(`- 评测日期：${date}`, `- 题目：\`evals/questions.json\`，共 ${questions.length} 道`, `- 大模型：\`${resolved!.id}\`（${resolved!.protocol === 'anthropic' ? 'Claude 协议' : 'OpenAI 兼容协议'}）`, '- 本报告由 `pnpm eval` 自动生成，逐题明细在 `evals/results/latest.json`', '');
  md.push('## 正确率', '', '| 模式 | 答对 | 正确率 |', '| --- | --- | --- |');
  md.push(`| 大模型模式（工具调用 + RAG 引用） | ${L.pass} / ${L.total} | **${pct(L.pass, L.total)}** |`);
  md.push(`| 本地检索模式（不调用大模型） | ${K.pass} / ${K.total} | **${pct(K.pass, K.total)}** |`, '');
  md.push('## 分类成绩', '', '| 类别 | 题数 | 大模型模式 | 本地检索模式 |', '| --- | --- | --- | --- |');
  for (const c of cats) {
    const a = runs.llm.filter((r) => r.cat === c), b = runs.local.filter((r) => r.cat === c);
    md.push(`| ${CAT_LABEL[c]} | ${a.length} | ${score(a).pass} / ${a.length} | ${score(b).pass} / ${b.length} |`);
  }
  md.push('', '## 检索对照', '', `只看检索这一步：对 ${ablation.total} 道带有目标物种的事实题和描述题，目标物种的段落是否排进前 3。`, '', '| 检索方式 | 命中 | 命中率 |', '| --- | --- | --- |');
  md.push(`| 仅关键词（BM25） | ${ablation.hits.keyword} / ${ablation.total} | ${pct(ablation.hits.keyword, ablation.total)} |`);
  md.push(`| 仅向量（multilingual-e5-small） | ${ablation.hits.vector} / ${ablation.total} | ${pct(ablation.hits.vector, ablation.total)} |`);
  md.push(`| 关键词 + 向量（RRF 融合） | ${ablation.hits.hybrid} / ${ablation.total} | ${pct(ablation.hits.hybrid, ablation.total)} |`, '');
  md.push('## 逐题结果', '', '| 编号 | 类别 | 问题 | 大模型模式 | 本地检索模式 |', '| --- | --- | --- | --- | --- |');
  const cell = (r: Row) => (r.pass ? '✓' : '✗ ' + r.failed.join('；').replace(/\|/g, '/'));
  questions.forEach((q, i) => md.push(`| ${q.id} | ${CAT_LABEL[q.cat]} | ${q.q.replace(/\|/g, '/')} | ${cell(runs.llm![i])} | ${cell(runs.local![i])} |`));
  md.push('', '## 判分方法', '');
  md.push('- 每道题在题目文件里写明检查项，全部通过才算答对：应定位到的物种、回答里应出现的关键事实、是否标注了属于目标物种的引用段落、应执行的地图操作、是否应被护栏拦下。');
  md.push('- 判分是自动的字符串和结构比对，没有人工复核，也没有用另一个模型打分。');
  md.push('- 大模型模式下，如果模型调用失败，引擎会退回本地检索，这道题按实际得到的回答判分。' + (fell.length ? `本次有 ${fell.length} 道题发生了这种情况：${fell.join('、')}。` : '本次没有发生这种情况。'));
  md.push('', '## 局限', '');
  md.push('- 每种模式只跑了一遍。大模型的输出有随机性，重跑时个别题目的结果可能变化。');
  md.push('- 30 道题由项目作者依据图鉴数据编写，规模小，覆盖的是本站的主要用法，不代表在任意鸟类问题上的表现。');
  md.push('- 关键事实用“回答中出现指定词语”判断，表述不同但意思正确的回答可能被判错，反之亦然。');
  md.push('- 这 30 道题在开发过程中也被用来发现和修正问题（调整过提示词和本地检索的流程），所以这里的正确率会比面对全新问题时偏高。');
  md.push('- 本地检索模式靠规则识别物种名和筛选条件，不理解问句的意图。名字本身也是类别词时（如兀鹫既是一个物种，也是一类鸟），或者问图鉴里有没有某种鸟时，容易答偏。');
  md.push('', '## 复现', '', '```bash', 'pnpm rag:build   # 生成资料段落和向量索引', 'pnpm eval        # 跑评测并更新本报告', '```', '');
  mkdirSync('docs', { recursive: true });
  writeFileSync(join('docs', '评测报告.md'), md.join('\n'));
  console.log(`\n大模型模式 ${L.pass}/${L.total}（${pct(L.pass, L.total)}），本地检索模式 ${K.pass}/${K.total}（${pct(K.pass, K.total)}）。报告已写入 docs/评测报告.md`);
} else {
  for (const [m, rows] of Object.entries(runs)) { const s = score(rows!); console.log(`${m}: ${s.pass}/${s.total}（${pct(s.pass, s.total)}）`); }
  console.log('两种模式没有都跑，未改写 docs/评测报告.md');
}
console.log('检索对照', JSON.stringify(ablation));

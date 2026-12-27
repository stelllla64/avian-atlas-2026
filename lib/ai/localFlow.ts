import type { IndexEntry, Locale } from '@/lib/data/schema';
import { answerLocal, findSpeciesMentions, hasAnyCriteria, parseCriteria, querySpecies, type SpeciesLoader } from '@/lib/data/search';
import { CitationBook, hybridSearch, type Hit, type RetrievalMode } from '@/lib/rag/retrieve';
import { stepDetail } from './describe';
import type { ChatEvent, ChatFinal, ChatStep, StepName } from './events';

/**
 * 不调用大模型的回答流程：规则问答 + RAG 检索。
 * 没有配置模型、模型出错或用户选择“只用本地检索”时使用，同样给出过程和引用。
 */

const FOCUS = new Set(['highlightSpecies', 'playMigration', 'compareSpecies']);

function clip(text: string, locale: Locale): string {
  const max = locale === 'zh' ? 170 : 340;
  return text.length > max ? text.slice(0, max).trimEnd() + '…' : text;
}

/** 对泛称描述题，从真实候选原文中选出与线索重合最多的一句，不拼接或改写原文。 */
function bestEvidence(hits: Hit[], question: string, group: string) {
  const clues = [...question.replace(group, '').matchAll(/(?=([\u3400-\u9fff]{2}))/g)].map((m) => m[1]);
  return hits.flatMap((hit) => hit.passage.text.split(/(?<=[。！？])/).map((sentence) => ({
    hit, sentence,
    score: [...new Set(clues)].filter((word) => sentence.includes(word)).length,
  }))).filter((e) => e.score >= 2).sort((a, b) => b.score - a.score)[0];
}

export async function* localFlow(
  question: string,
  locale: Locale,
  entries: IndexEntry[],
  loadSpecies: SpeciesLoader,
): AsyncGenerator<ChatEvent> {
  const zh = locale === 'zh';
  const byId = new Map(entries.map((e) => [e.id, e]));
  const steps: ChatStep[] = [];
  let n = 0;
  const begin = (name: StepName, detail: string): ChatStep => {
    const step: ChatStep = { id: 'local-' + ++n, name, detail, status: 'running' };
    steps.push(step);
    return step;
  };
  const show = (step: ChatStep): ChatEvent => ({ t: 'step', step: { ...step } });

  // 1. 规则问答：识别物种名、季节、迁徙、比较和筛选条件
  const s1 = begin('searchSpecies', question.slice(0, 40));
  yield show(s1);
  const base = await answerLocal(question, entries, locale, loadSpecies, { brief: true });
  s1.status = 'done';
  s1.result = zh ? `匹配到 ${base.speciesIds.length} 种` : `${base.speciesIds.length} matched`;
  yield show(s1);

  // 2. RAG：在资料段落里检索，给回答配上可以核对的出处
  const book = new CitationBook();
  let content = base.content;
  let speciesIds = base.speciesIds;
  let retrieval: RetrievalMode | undefined;
  const mentioned = findSpeciesMentions(question, entries).length > 0;
  const criteria = parseCriteria(question, entries);
  // 三种情况：点名了某种鸟 → 只在它的资料里找；给了筛选条件 → 在符合条件的鸟里找；都没有 → 在全部资料里找
  const focused = base.actions.some((a) => FOCUS.has(a.name));
  const candidates = !mentioned && hasAnyCriteria(criteria) ? querySpecies(entries, criteria).map((e) => e.id) : [];
  const filtered = candidates.length > 1;
  const open = !mentioned && !candidates.length && !base.actions.length && question.trim().length >= 6;
  if (focused || filtered || open) {
    const s2 = begin('searchKnowledge', question.slice(0, 40));
    yield show(s2);
    let hits: Hit[] = [];
    try {
      const res = focused
        ? await hybridSearch(question, { locale, speciesIds: speciesIds.slice(0, 2), k: speciesIds.length > 1 ? 2 : 3, perSpecies: speciesIds.length > 1 ? 1 : 3 })
        : filtered
          ? await hybridSearch(question, { locale, speciesIds: candidates, k: 2, perSpecies: 1 })
          : await hybridSearch(question, { locale, k: 3, perSpecies: 1 });
      retrieval = res.mode;
      // 没有点名物种时，只采信关键词和向量都认可（或只有关键词可用时排名靠前）的段落
      hits = focused ? res.hits : res.hits.filter((h) => h.keywordRank !== null && (res.mode === 'keyword' ? h.keywordRank <= 3 : h.vectorRank !== null));
      s2.status = 'done';
      s2.result = zh ? `找到 ${hits.length} 段相关资料` : `${hits.length} passages`;
    } catch {
      s2.status = 'error';
      s2.result = zh ? '资料库暂不可用' : 'knowledge base unavailable';
    }
    yield show(s2);
    if (filtered && criteria.keyword) {
      const evidence = bestEvidence(hits, question, criteria.keyword);
      if (evidence) {
        const ref = book.add(evidence.hit.passage);
        content = (zh ? '最符合描述的是' : 'Closest match: ') + ref.title + (zh ? '。' : '.') +
          '\n' + evidence.sentence.trim() + ' [' + ref.n + ']';
        speciesIds = [ref.speciesId];
      } else {
        content = zh ? '找到多个候选，但现有资料不足以确认是哪一种。请补充特征。'
          : 'Several species match the group, but the evidence is inconclusive. Please add another clue.';
        speciesIds = [];
      }
      base.actions = [];
    } else if (hits.length) {
      const lines = hits.map((h) => {
        const c = book.add(h.passage);
        return focused ? `${clip(h.passage.text, locale)} [${c.n}]` : `· ${h.passage.title}：${clip(h.passage.text, locale)} [${c.n}]`;
      });
      const hitIds = [...new Set(hits.map((h) => h.passage.speciesId))];
      if (focused) {
        content = [content, ...lines].join('\n');
      } else if (filtered) {
        content = [content, zh ? '其中与提问最相关的资料：' : 'Most relevant passages among them:', ...lines].join('\n');
        speciesIds = [...new Set([...hitIds, ...speciesIds])].slice(0, 8);
      } else {
        content = [zh ? '在图鉴资料里找到这些相关内容：' : 'These passages in the atlas look relevant:', ...lines].join('\n');
        speciesIds = hitIds;
      }
    }
  }

  // 3. 地图动作
  for (const a of base.actions) {
    const step = begin(a.name, stepDetail(a.name, a.args as Record<string, unknown>, byId, locale));
    step.status = 'done';
    yield show(step);
  }

  const answer: ChatFinal = { mode: 'local', content, speciesIds, actions: base.actions, citations: book.all(), steps, retrieval };
  yield { t: 'delta', text: content };
  yield { t: 'final', answer };
}

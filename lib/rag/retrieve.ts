import type { Locale } from '@/lib/data/schema';
import { scoreBm25 } from './bm25';
import type { Passage } from './chunk';
import { embed } from './embed';
import { loadRagIndex, type RagIndex } from './store';

/**
 * RAG 混合检索：关键词（BM25）和向量（余弦相似度）各取一份排名，
 * 用“倒数排名融合”（RRF）合并。两路都靠前的段落排在最前面，
 * 只在一路出现的段落也不会被漏掉。
 */

export type RetrievalMode = 'hybrid' | 'keyword' | 'vector';

export interface Hit {
  passage: Passage;
  score: number;
  /** 在两路检索中各自的名次（从 1 开始），未进入候选为 null */
  keywordRank: number | null;
  vectorRank: number | null;
}

export interface SearchOptions {
  locale: Locale;
  /** 只在这些物种的段落里找 */
  speciesIds?: string[];
  k?: number;
  mode?: RetrievalMode;
  /** 同一物种最多返回几段，避免一种鸟占满结果 */
  perSpecies?: number;
  /** 测试时注入：返回问题的单位向量 */
  embedQuery?: (q: string) => Promise<Float32Array>;
  /** 向量模型的等待上限，超时就只用关键词 */
  vectorTimeoutMs?: number;
  index?: RagIndex;
}

export interface SearchResult {
  hits: Hit[];
  /** 实际用到的检索方式；向量不可用时会从 hybrid 降级为 keyword */
  mode: RetrievalMode;
}

const RRF_K = 60;
const POOL = 40;

function topIndices(scores: Float32Array, allowed: Uint8Array | null, n: number): number[] {
  const idx: number[] = [];
  for (let i = 0; i < scores.length; i++) if (scores[i] > 0 && (!allowed || allowed[i])) idx.push(i);
  idx.sort((a, b) => scores[b] - scores[a]);
  return idx.slice(0, n);
}

function vectorScores(index: RagIndex, q: Float32Array): Float32Array {
  const dim = index.meta.dim;
  const vecs = index.vectors!;
  const out = new Float32Array(index.passages.length);
  for (let i = 0; i < out.length; i++) {
    let dot = 0;
    const off = i * dim;
    for (let d = 0; d < dim; d++) dot += vecs[off + d] * q[d];
    // 加 1 保证为正数，方便与“未命中 = 0”区分
    out[i] = dot / 127 + 1;
  }
  return out;
}

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<null>((r) => (timer = setTimeout(() => r(null), ms)))]);
  } finally {
    clearTimeout(timer);
  }
}

export async function hybridSearch(query: string, opts: SearchOptions): Promise<SearchResult> {
  const index = opts.index ?? (await loadRagIndex());
  const k = opts.k ?? 6;
  const want = opts.mode ?? 'hybrid';
  const q = query.trim().slice(0, 500);
  if (!q) return { hits: [], mode: want };

  let allowed: Uint8Array | null = null;
  if (opts.speciesIds?.length) {
    allowed = new Uint8Array(index.passages.length);
    for (const id of opts.speciesIds) for (const i of index.bySpecies.get(id) ?? []) allowed[i] = 1;
  }

  const kwRank = want === 'vector' ? [] : topIndices(scoreBm25(index.bm25, q), allowed, POOL);

  let vecRank: number[] = [];
  let vectorUsed = false;
  // RAG_VECTOR=off：不加载向量模型，只用关键词（离线环境和单元测试用）；测试注入的 embedQuery 不受影响
  const vectorEnabled = Boolean(opts.embedQuery) || process.env.RAG_VECTOR !== 'off';
  if (want !== 'keyword' && index.vectors && vectorEnabled) {
    try {
      const qv = await withTimeout(
        opts.embedQuery ? opts.embedQuery(q) : embed([q], 'query').then((v) => v[0]),
        opts.vectorTimeoutMs ?? 8000,
      );
      if (qv) {
        vecRank = topIndices(vectorScores(index, qv), allowed, POOL);
        vectorUsed = true;
      }
    } catch {
      vectorUsed = false;
    }
  }

  const fused = new Map<number, Hit>();
  const add = (list: number[], key: 'keywordRank' | 'vectorRank') =>
    list.forEach((i, r) => {
      const hit = fused.get(i) ?? { passage: index.passages[i], score: 0, keywordRank: null, vectorRank: null };
      hit[key] = r + 1;
      hit.score += 1 / (RRF_K + r + 1);
      fused.set(i, hit);
    });
  add(kwRank, 'keywordRank');
  add(vecRank, 'vectorRank');

  // 与提问语言相同的段落略微优先，便于直接引用；另一种语言的段落仍然可以入选
  const ranked = [...fused.values()]
    .map((h) => ({ ...h, score: h.score * (h.passage.lang === opts.locale ? 1.15 : 1) }))
    .sort((a, b) => b.score - a.score);

  const per = opts.perSpecies ?? (opts.speciesIds?.length === 1 ? k : 3);
  const seen = new Map<string, number>();
  const hits: Hit[] = [];
  for (const h of ranked) {
    const n = seen.get(h.passage.speciesId) ?? 0;
    if (n >= per) continue;
    seen.set(h.passage.speciesId, n + 1);
    hits.push(h);
    if (hits.length >= k) break;
  }
  const mode: RetrievalMode = want === 'vector' ? 'vector' : vectorUsed && want === 'hybrid' ? 'hybrid' : 'keyword';
  return { hits, mode };
}

/* ───────────── 引用 ───────────── */

export interface Citation {
  /** 回答正文里的编号，对应 [1] [2] */
  n: number;
  passageId: string;
  speciesId: string;
  title: string;
  text: string;
  lang: Locale;
  source: { name: string; url: string };
}

/** 一次对话里的引用编号本：同一段落始终是同一个编号 */
export class CitationBook {
  private byId = new Map<string, Citation>();

  add(p: Passage): Citation {
    const old = this.byId.get(p.id);
    if (old) return old;
    const c: Citation = { n: this.byId.size + 1, passageId: p.id, speciesId: p.speciesId, title: p.title, text: p.text, lang: p.lang, source: p.source };
    this.byId.set(p.id, c);
    return c;
  }

  all(): Citation[] {
    return [...this.byId.values()];
  }

  /** 只保留正文里真正引用到的编号；正文没有任何编号时返回空数组 */
  cited(text: string): Citation[] {
    const used = new Set([...text.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])));
    return this.all().filter((c) => used.has(c.n));
  }
}

/** 去掉正文里不存在的引用编号（模型偶尔会写出没有给过的编号） */
export function stripUnknownCitations(text: string, known: number): string {
  return text.replace(/\[(\d{1,2})\]/g, (m, d: string) => (Number(d) >= 1 && Number(d) <= known ? m : ''));
}

/**
 * RAG 关键词检索：BM25。
 * 中文没有空格，按“单字 + 相邻两字”切词；英文按单词切并做很轻的词形归一。
 */

const STOP_EN = new Set(
  'the a an of in on at to for and or is are was were be been it its this that these those with by from as about into than then which who whom what where when how does do did has have had not but also can may their they them there here over such most more some any all each other'.split(' '),
);
const STOP_ZH = new Set('的了是在和与及或也都就而被把对从到于为以其之并及等这那有个种只吗呢啊吧呀么'.split(''));

function stem(w: string): string {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is')) return w.slice(0, -1);
  return w;
}

export function tokenize(text: string): string[] {
  const out: string[] = [];
  const lower = text.toLowerCase().normalize('NFKC');
  for (const m of lower.matchAll(/[a-z0-9\u00c0-\u024f]+|[\u3400-\u9fff]+/g)) {
    const run = m[0];
    if (/^[\u3400-\u9fff]/.test(run)) {
      const chars = [...run];
      for (let i = 0; i < chars.length; i++) {
        if (!STOP_ZH.has(chars[i])) out.push(chars[i]);
        if (i + 1 < chars.length) out.push(chars[i] + chars[i + 1]);
      }
    } else if (run.length >= 2 && !STOP_EN.has(run)) {
      out.push(stem(run));
    }
  }
  return out;
}

export interface Bm25Index {
  size: number;
  avgLen: number;
  lengths: Float32Array;
  /** 词 → [文档下标, 词频, 文档下标, 词频, …] */
  postings: Map<string, number[]>;
}

export function buildBm25(docs: string[]): Bm25Index {
  const postings = new Map<string, number[]>();
  const lengths = new Float32Array(docs.length);
  let total = 0;
  docs.forEach((doc, i) => {
    const tf = new Map<string, number>();
    const tokens = tokenize(doc);
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    lengths[i] = tokens.length;
    total += tokens.length;
    for (const [t, n] of tf) {
      let list = postings.get(t);
      if (!list) postings.set(t, (list = []));
      list.push(i, n);
    }
  });
  return { size: docs.length, avgLen: docs.length ? total / docs.length : 0, lengths, postings };
}

const K1 = 1.2;
const B = 0.75;

/** 返回每篇文档的 BM25 分数（未命中为 0） */
export function scoreBm25(index: Bm25Index, query: string): Float32Array {
  const scores = new Float32Array(index.size);
  for (const term of new Set(tokenize(query))) {
    const list = index.postings.get(term);
    if (!list) continue;
    const df = list.length / 2;
    const idf = Math.log(1 + (index.size - df + 0.5) / (df + 0.5));
    for (let i = 0; i < list.length; i += 2) {
      const doc = list[i];
      const tf = list[i + 1];
      scores[doc] += (idf * (tf * (K1 + 1))) / (tf + K1 * (1 - B + (B * index.lengths[doc]) / index.avgLen));
    }
  }
  return scores;
}

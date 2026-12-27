import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SpeciesSchema } from '@/lib/data/schema';
import { buildBm25, scoreBm25, tokenize } from '@/lib/rag/bm25';
import { chunkText, MAX_CHARS, packSentences, passagesOf, splitSentences } from '@/lib/rag/chunk';
import { quantize } from '@/lib/rag/embed';
import { CitationBook, hybridSearch, stripUnknownCitations } from '@/lib/rag/retrieve';
import { loadRagIndex } from '@/lib/rag/store';

const species = (id: string) => SpeciesSchema.parse(JSON.parse(readFileSync(`public/data/species/${id}.json`, 'utf8')));

describe('切段', () => {
  it('中文按句末标点切句，英文按句号加空格切句', () => {
    expect(splitSentences('丹顶鹤是鹤类。它头顶有红色肉冠！真的吗？', 'zh')).toHaveLength(3);
    expect(splitSentences('The crane is tall. It has a red crown. Dr. Li saw it.', 'en').length).toBeGreaterThanOrEqual(3);
  });

  it('每段不超过上限，相邻段落重叠上一段的最后一句', () => {
    const sentences = Array.from({ length: 12 }, (_, i) => `这是第${i}句用来测试切段长度的话。`);
    const chunks = packSentences(sentences, 60, '');
    expect(chunks.length).toBeGreaterThan(2);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(60);
    expect(chunks[1].startsWith(sentences[sentences.indexOf(chunks[0].slice(-sentences[0].length))])).toBe(true);
  });

  it('超长的单句会被硬切', () => {
    // 一句没有任何标点的长话，内容不重复
    const long = Array.from({ length: 160 }, (_, i) => '鸟' + i).join('');
    const chunks = chunkText(long, 'zh');
    expect(chunks.length).toBe(Math.ceil(long.length / MAX_CHARS.zh));
    expect(Math.max(...chunks.map((c) => c.length))).toBeLessThanOrEqual(MAX_CHARS.zh);
    expect(chunks.join('')).toBe(long);
  });

  it('一个物种切成中英文段落，编号唯一且稳定', () => {
    const sp = species('ciconia-boyciana');
    const ps = passagesOf(sp);
    expect(new Set(ps.map((p) => p.id)).size).toBe(ps.length);
    expect(ps[0].id).toBe('ciconia-boyciana#zh-1');
    expect(ps.filter((p) => p.kind === 'migration' && p.lang === 'zh')).toHaveLength(sp.migration!.routes.length);
    expect(ps.find((p) => p.kind === 'profile' && p.lang === 'zh')!.text).toContain('濒危');
    expect(ps.every((p) => p.source.url.startsWith('https://'))).toBe(true);
    expect(passagesOf(sp).map((p) => p.id)).toEqual(ps.map((p) => p.id));
  });
});

describe('关键词检索 BM25', () => {
  it('中文切成单字和相邻两字，英文做词形归一', () => {
    expect(tokenize('丹顶鹤')).toEqual(expect.arrayContaining(['丹', '丹顶', '顶鹤']));
    // 复数去掉词尾，停用词被丢弃；索引和提问用同一套规则，所以能对上
    expect(tokenize('The cranes and the eagles')).toEqual(['crane', 'eagle']);
    expect(tokenize('species')).toEqual(tokenize('Species'));
  });

  it('命中关键词的文档排在前面，没有命中的得 0 分', () => {
    const index = buildBm25(['丹顶鹤在盐城越冬', '白头海雕分布在北美洲', '帝企鹅生活在南极']);
    const scores = scoreBm25(index, '丹顶鹤越冬');
    expect(scores[0]).toBeGreaterThan(0);
    expect(scores[1]).toBe(0);
    expect(scores[2]).toBe(0);
  });
});

describe('向量量化', () => {
  it('压成 int8 并限制在 ±127', () => {
    expect([...quantize(new Float32Array([1, -1, 0.5, 0, 2]))]).toEqual([127, -127, 64, 0, 127]);
  });
});

describe('引用编号', () => {
  const p = (id: string) => ({ id, speciesId: 'grus-japonensis', lang: 'zh' as const, kind: 'intro' as const, title: 't', text: id, source: { name: 'n', url: 'https://x.org' } });

  it('同一段落始终是同一个编号', () => {
    const book = new CitationBook();
    expect(book.add(p('a')).n).toBe(1);
    expect(book.add(p('b')).n).toBe(2);
    expect(book.add(p('a')).n).toBe(1);
    expect(book.all()).toHaveLength(2);
  });

  it('只保留正文里真正引用到的段落', () => {
    const book = new CitationBook();
    book.add(p('a'));
    book.add(p('b'));
    expect(book.cited('头顶有红色肉冠 [2]。').map((c) => c.passageId)).toEqual(['b']);
    expect(book.cited('没有编号')).toEqual([]);
  });

  it('去掉模型编造的编号', () => {
    expect(stripUnknownCitations('事实一 [1]，事实二 [7]。', 2)).toBe('事实一 [1]，事实二 。');
  });
});

describe('混合检索（使用已生成的索引）', () => {
  it('索引覆盖全部物种，向量矩阵尺寸正确', async () => {
    const index = await loadRagIndex();
    expect(index.bySpecies.size).toBe(242);
    expect(index.vectors?.length).toBe(index.passages.length * index.meta.dim);
  });

  it('关键词检索能按描述找到物种', async () => {
    const res = await hybridSearch('哪种鸟因为头顶有红色肉冠而得名', { locale: 'zh', mode: 'keyword', k: 3 });
    expect(res.mode).toBe('keyword');
    expect(res.hits[0].passage.speciesId).toBe('grus-japonensis');
    expect(res.hits[0].keywordRank).toBe(1);
  });

  it('限定物种时只返回该物种的段落', async () => {
    const res = await hybridSearch('迁徙路线', { locale: 'zh', mode: 'keyword', speciesIds: ['ciconia-boyciana'], k: 5 });
    expect(res.hits.length).toBeGreaterThan(0);
    expect(res.hits.every((h) => h.passage.speciesId === 'ciconia-boyciana')).toBe(true);
  });

  it('两路排名用 RRF 融合：两路都靠前的段落排第一', async () => {
    const index = await loadRagIndex();
    // 用目标段落自己的向量当作问题向量，模拟“语义上最接近”
    const target = index.passages.findIndex((x) => x.id === 'grus-japonensis#zh-1');
    const q = new Float32Array(index.meta.dim);
    for (let d = 0; d < q.length; d++) q[d] = index.vectors![target * index.meta.dim + d] / 127;
    const res = await hybridSearch('头顶有红色肉冠', { locale: 'zh', k: 3, embedQuery: async () => q });
    expect(res.mode).toBe('hybrid');
    expect(res.hits[0].passage.id).toBe('grus-japonensis#zh-1');
    expect(res.hits[0].keywordRank).not.toBeNull();
    expect(res.hits[0].vectorRank).toBe(1);
  });

  it('向量模型不可用时退回关键词检索', async () => {
    const res = await hybridSearch('帝企鹅', { locale: 'zh', k: 3, embedQuery: async () => Promise.reject(new Error('no model')) });
    expect(res.mode).toBe('keyword');
    expect(res.hits[0].passage.speciesId).toBe('aptenodytes-forsteri');
  });

  it('同一物种最多占用限定的条数', async () => {
    const res = await hybridSearch('企鹅', { locale: 'zh', mode: 'keyword', k: 6, perSpecies: 1 });
    const ids = res.hits.map((h) => h.passage.speciesId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

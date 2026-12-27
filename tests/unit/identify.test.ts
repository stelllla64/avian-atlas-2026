import { describe, expect, it } from 'vitest';
import type { IndexEntry } from '@/lib/data/schema';
import {
  fitSize,
  isLowConfidence,
  matchCandidates,
  parseVisionReply,
  speciesCatalog,
  visionPrompt,
} from '@/lib/data/identify';

const entry = (id: string, en: string, la: string) => ({ id, names: { zh: id, en, la } }) as unknown as IndexEntry;
const entries = [
  entry('grus-japonensis', 'Red-crowned Crane', 'Grus japonensis'),
  entry('grus-grus', 'Common Crane', 'Grus grus'),
  entry('nipponia-nippon', 'Crested Ibis', 'Nipponia nippon'),
];

describe('识鸟辅助函数', () => {
  it('按长边缩放且不放大', () => {
    expect(fitSize(4000, 3000)).toEqual({ width: 768, height: 576 });
    expect(fitSize(1000, 2000)).toEqual({ width: 384, height: 768 });
    expect(fitSize(500, 300)).toEqual({ width: 500, height: 300 });
  });
  it('低置信判断', () => {
    expect(isLowConfidence([])).toBe(true);
    expect(isLowConfidence([{ score: 0.3 }])).toBe(true);
    expect(isLowConfidence([{ score: 0.9 }])).toBe(false);
  });
  it('提示词包含完整物种清单', () => {
    expect(speciesCatalog(entries).split('\n')).toHaveLength(3);
    expect(visionPrompt(entries)).toContain('grus-japonensis | Red-crowned Crane | Grus japonensis');
  });
});

describe('parseVisionReply', () => {
  it('从夹带文字或代码块的回复中取出 JSON', () => {
    const r = parseVisionReply('好的：\n```json\n{"isBird":true,"guess":"Red-crowned Crane","candidates":[{"id":"grus-japonensis","confidence":0.9}]}\n```');
    expect(r?.candidates[0].id).toBe('grus-japonensis');
  });
  it('非法 JSON 或缺少花括号返回 null', () => {
    expect(parseVisionReply('not json')).toBeNull();
    expect(parseVisionReply('{"isBird": true, ')).toBeNull();
  });
  it('字段越界返回 null', () => {
    expect(parseVisionReply('{"isBird":true,"candidates":[{"id":"a","confidence":1.5}]}')).toBeNull();
    expect(parseVisionReply('{"isBird":"yes","candidates":[]}')).toBeNull();
  });
});

describe('matchCandidates', () => {
  it('按 id 对应、拉丁名与英文名兜底，丢弃清单外条目并去重排序', () => {
    const r = matchCandidates(
      {
        isBird: true,
        guess: '  Red-crowned Crane (Grus japonensis) ',
        candidates: [
          { id: 'Common Crane', confidence: 0.2 },
          { id: 'grus-japonensis', confidence: 0.8 },
          { id: 'Grus japonensis', confidence: 0.7 },
          { id: 'unknown-bird', confidence: 0.6 },
          { id: 'nipponia nippon', confidence: 0.1 },
        ],
      },
      entries,
    );
    expect(r.guess).toBe('Red-crowned Crane (Grus japonensis)');
    expect(r.results).toEqual([
      { id: 'grus-japonensis', score: 0.8 },
      { id: 'grus-grus', score: 0.2 },
      { id: 'nipponia-nippon', score: 0.1 },
    ]);
  });
  it('按 k 截断，空 guess 变为 null', () => {
    const r = matchCandidates(
      { isBird: true, guess: '', candidates: entries.map((e, i) => ({ id: e.id, confidence: 0.5 - i * 0.1 })) },
      entries,
      2,
    );
    expect(r.results.map((x) => x.id)).toEqual(['grus-japonensis', 'grus-grus']);
    expect(r.guess).toBeNull();
  });
});

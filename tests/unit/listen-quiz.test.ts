import { describe, expect, it } from 'vitest';
import type { IndexEntry } from '@/lib/data/schema';
import {
  buildLatinIndex,
  isUncertain,
  matchAtlas,
  strongestSegments,
  topPredictions,
  usesModelSynonym,
  type BirdnetPred,
} from '@/lib/data/birdnet';
import { makeQuestion, makeRound, scoreFor, seededRandom } from '@/lib/data/quiz';

const sp = (id: string, la: string, family = 'F' + id, order = 'O') =>
  ({ id, names: { zh: id, en: id, la }, family: { zh: family, en: family, la: family }, order: { zh: order, en: order, la: order } }) as unknown as IndexEntry;

const pred = (index: number, scientificName: string, confidence: number, geoscore = 1): BirdnetPred => ({
  index,
  scientificName,
  commonName: scientificName,
  commonNameI18n: scientificName,
  confidence,
  geoscore,
});

describe('birdnet helpers', () => {
  const idx = buildLatinIndex([sp('accipiter-nisus', 'Accipiter nisus'), sp('grus-grus', 'Grus grus')]);

  it('matches Latin names case-insensitively', () => {
    expect(matchAtlas('accipiter  NISUS', idx)).toBe('accipiter-nisus');
    expect(matchAtlas('Passer domesticus', idx)).toBeNull();
  });

  it('识别蓑羽鹤时显示模型异名，不把大小写差异或其他鸟误作异名', () => {
    const crane = sp('grus-virgo', 'Grus virgo');
    const index = buildLatinIndex([crane]);
    const [result] = topPredictions([pred(0, 'Anthropoides virgo', 0.96)], index);
    expect(result.atlasId).toBe(crane.id);
    expect(usesModelSynonym(result, crane)).toBe(true);
    expect(usesModelSynonym({ ...result, scientificName: ' GRUS  VIRGO ' }, crane)).toBe(false);
    expect(usesModelSynonym({ ...result, atlasId: null }, crane)).toBe(false);
  });

  it('sorts, filters and maps to atlas ids', () => {
    const r = topPredictions([pred(0, 'Grus grus', 0.2), pred(1, 'Accipiter nisus', 0.9), pred(2, 'X y', 0.001)], idx);
    expect(r.map((x) => x.atlasId)).toEqual(['accipiter-nisus', 'grus-grus']);
  });

  it('drops locally rare species when the location filter is on', () => {
    const r = topPredictions([pred(0, 'Grus grus', 0.8, 0.001), pred(1, 'Accipiter nisus', 0.5, 0.4)], idx, { useGeo: true });
    expect(r).toHaveLength(1);
    expect(r[0].scientificName).toBe('Accipiter nisus');
  });

  it('flags uncertain results', () => {
    expect(isUncertain([])).toBe(true);
    expect(isUncertain([{ confidence: 0.1 }])).toBe(true);
    expect(isUncertain([{ confidence: 0.7 }])).toBe(false);
  });

  it('finds the strongest segments for a species', () => {
    const segs = [0, 1.5, 3].map((start, i) => ({ start, end: start + 3, preds: [pred(7, 'A b', [0.05, 0.6, 0.3][i])] }));
    expect(strongestSegments(segs, 7).map((s) => s.start)).toEqual([1.5, 3]);
  });
});

describe('quiz helpers', () => {
  const pool = [
    sp('a-a', 'A a', 'F1', 'O1'),
    sp('a-b', 'A b', 'F1', 'O1'),
    sp('a-c', 'A c', 'F1', 'O1'),
    sp('a-d', 'A d', 'F1', 'O1'),
    sp('b-a', 'B a', 'F2', 'O2'),
    sp('b-b', 'B b', 'F3', 'O2'),
    sp('c-a', 'C a', 'F4', 'O3'),
    sp('c-b', 'C b', 'F5', 'O3'),
  ];

  it('is reproducible with the same seed', () => {
    const a = makeRound(pool, pool, 'easy', seededRandom(42), 5);
    const b = makeRound(pool, pool, 'easy', seededRandom(42), 5);
    expect(a).toEqual(b);
  });

  it('builds 4 unique options including the answer', () => {
    for (let s = 0; s < 20; s++) {
      const q = makeQuestion(pool[s % pool.length], pool, s % 2 ? 'hard' : 'easy', seededRandom(s));
      expect(q.options).toHaveLength(4);
      expect(new Set(q.options).size).toBe(4);
      expect(q.options).toContain(q.answer);
    }
  });

  it('hard mode prefers distractors from the same family', () => {
    const q = makeQuestion(pool[0], pool, 'hard', seededRandom(1));
    expect(q.options.slice().sort()).toEqual(['a-a', 'a-b', 'a-c', 'a-d']);
  });

  it('easy mode prefers other orders', () => {
    const q = makeQuestion(pool[0], pool, 'easy', seededRandom(1));
    expect(q.options.filter((o) => o.startsWith('a-'))).toEqual(['a-a']);
  });

  it('rounds never repeat an answer', () => {
    const r = makeRound(pool, pool, 'hard', seededRandom(3), 10);
    expect(r).toHaveLength(pool.length);
    expect(new Set(r.map((q) => q.answer)).size).toBe(pool.length);
  });

  it('rewards streaks', () => {
    expect(scoreFor(false, 3)).toBe(0);
    expect(scoreFor(true, 1)).toBe(10);
    expect(scoreFor(true, 3)).toBe(14);
    expect(scoreFor(true, 20)).toBe(20);
  });
});

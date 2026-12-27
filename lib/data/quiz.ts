import type { IndexEntry } from './schema';

export type Difficulty = 'easy' | 'hard';

export interface QuizQuestion {
  answer: string;
  options: string[];
}

export const ROUND_SIZE = 10;
export const OPTION_COUNT = 4;

/** 可复现的伪随机数（mulberry32），便于测试和「再来同一局」 */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

type QuizEntry = Pick<IndexEntry, 'id' | 'family' | 'order'>;

/**
 * 出一道题：答案加 3 个干扰项，互不重复。
 * 困难模式优先从同科、再从同目里挑干扰项，听起来更像。
 */
export function makeQuestion(
  answer: QuizEntry,
  pool: readonly QuizEntry[],
  difficulty: Difficulty,
  rand: () => number,
): QuizQuestion {
  const others = pool.filter((s) => s.id !== answer.id);
  const tiers: QuizEntry[][] =
    difficulty === 'hard'
      ? [
          others.filter((s) => s.family.la === answer.family.la),
          others.filter((s) => s.family.la !== answer.family.la && s.order.la === answer.order.la),
          others.filter((s) => s.order.la !== answer.order.la),
        ]
      : [others.filter((s) => s.order.la !== answer.order.la), others.filter((s) => s.order.la === answer.order.la)];
  const picked: string[] = [];
  for (const tier of tiers) {
    for (const s of shuffle(tier, rand)) {
      if (picked.length >= OPTION_COUNT - 1) break;
      picked.push(s.id);
    }
  }
  return { answer: answer.id, options: shuffle([answer.id, ...picked], rand) };
}

/** 一局题目：答案只从有录音的物种里抽，干扰项可来自全部物种 */
export function makeRound(
  withAudio: readonly QuizEntry[],
  pool: readonly QuizEntry[],
  difficulty: Difficulty,
  rand: () => number,
  size = ROUND_SIZE,
): QuizQuestion[] {
  return shuffle(withAudio, rand)
    .slice(0, size)
    .map((s) => makeQuestion(s, pool, difficulty, rand));
}

/** 答对得分：基础 10 分，连对每题额外加 2 分，最多加 10 分 */
export function scoreFor(correct: boolean, streak: number): number {
  return correct ? 10 + Math.min(10, Math.max(0, streak - 1) * 2) : 0;
}
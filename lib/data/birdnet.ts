import type { IndexEntry } from './schema';

/** BirdNET worker 返回的单个物种预测 */
export interface BirdnetPred {
  index: number;
  scientificName: string;
  commonName: string;
  commonNameI18n: string;
  confidence: number;
  geoscore: number;
}

export interface BirdnetSegment {
  start: number;
  end: number;
  preds: BirdnetPred[];
}

/** 对应到图鉴后的识别结果 */
export interface SoundResult extends BirdnetPred {
  /** 本站收录的物种 id，未收录为 null */
  atlasId: string | null;
}

export const SAMPLE_RATE = 48000;
export const WINDOW_SEC = 3;
/** 最多分析的录音时长（秒），避免长文件拖慢页面 */
export const MAX_SECONDS = 60;
/** 开启「按所在地筛选」时，地理先验低于此值的物种视为当地罕见 */
export const MIN_GEOSCORE = 0.03;
export const UNCERTAIN_BELOW = 0.25;

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** 以拉丁学名建立索引，用于把 BirdNET 结果对应到图鉴物种 */
export function buildLatinIndex(species: Pick<IndexEntry, 'id' | 'names'>[]): Map<string, string> {
  const map = new Map(species.map((s) => [norm(s.names.la), s.id]));
  // Avibase 64DDD14D: older BirdNET labels use Anthropoides for this species.
  const crane = map.get('grus virgo');
  if (crane && !map.has('anthropoides virgo')) map.set('anthropoides virgo', crane);
  return map;
}

export function matchAtlas(scientificName: string, index: Map<string, string>): string | null {
  return index.get(norm(scientificName)) ?? null;
}

/** 仅比较已匹配到同一图鉴条目的模型标签，大小写或空白差异不算异名。 */
export function usesModelSynonym(result: Pick<SoundResult, 'atlasId' | 'scientificName'>, entry: Pick<IndexEntry, 'id' | 'names'>) {
  return result.atlasId === entry.id && norm(result.scientificName) !== norm(entry.names.la);
}

const otherSounds = new Set(['Dog', 'Engine', 'Environmental', 'Fireworks', 'Gun', 'Noise',
  'Power tools', 'Siren', 'Human vocal', 'Human non-vocal', 'Human whistle',
  'Gryllus assimilis', 'Miogryllus saussurei']);
export const isBackground = (p: BirdnetPred) => otherSounds.has(p.scientificName);
export function leadingBackground(pooled: BirdnetPred[]) {
  const best = pooled.reduce<BirdnetPred | undefined>((a, b) =>
    Number.isFinite(b.confidence) && b.confidence >= .01 && (!a || b.confidence > a.confidence) ? b : a, undefined);
  return best && isBackground(best) ? best : null;
}

/** Global uses the native pooled scores. Atlas mode compares the strongest two
 * 3-second windows so short calls are not drowned out by long silent sections.
 * These overlapping windows are not independent votes or calibrated probabilities.
 * No filename, reference label or expected species is passed in. */
export function atlasWindowScores(pooled: BirdnetPred[], segments: BirdnetSegment[], index: Map<string,string>) {
  const local = pooled.filter(p => index.has(norm(p.scientificName)));
  if (!segments.length) return local;
  const top = new Map(local.map(p => [p.index, [0, 0]]));
  for (const frame of segments) {
    for (const p of frame.preds) {
      const pair = top.get(p.index);
      if (!pair || !Number.isFinite(p.confidence)) continue;
      if (p.confidence > pair[0]) { pair[1] = pair[0]; pair[0] = p.confidence; }
      else if (p.confidence > pair[1]) pair[1] = p.confidence;
    }
  }
  return local.map(p => {
    const [a,b] = top.get(p.index)!;
    return {...p, confidence: (a+b)/Math.min(2,segments.length)};
  });
}

export function ambiguousPair(results: SoundResult[]) {
  const [a,b]=results;
  return !!(a && b && a.confidence < .65 && b.confidence >= a.confidence * .5 &&
    norm(a.scientificName).split(' ')[0] === norm(b.scientificName).split(' ')[0]);
}

/** 取前 n 个鸟种；人声等单独说明，异名只保留更高的分数。 */
export function topPredictions(
  pooled: BirdnetPred[],
  index: Map<string, string>,
  { n = 5, minConf = 0.01, useGeo = false }: { n?: number; minConf?: number; useGeo?: boolean } = {},
): SoundResult[] {
  const seen = new Set<string>();
  return pooled
    .filter((p) => !isBackground(p) && Number.isFinite(p.confidence) && p.confidence >= minConf)
    .filter((p) => !useGeo || p.geoscore >= MIN_GEOSCORE)
    .sort((a, b) => b.confidence - a.confidence)
    .map((p) => ({ ...p, atlasId: matchAtlas(p.scientificName, index) }))
    .filter((p) => {
      const key = p.atlasId ?? norm(p.scientificName);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, n);
}

export function isUncertain(results: Pick<SoundResult, 'confidence'>[]): boolean {
  return results.length === 0 || results[0].confidence < UNCERTAIN_BELOW;
}

/** 某物种在各个 3 秒片段中的置信度，用于在声谱图上标出鸣叫位置 */
export function segmentScores(segments: BirdnetSegment[], index: number): { start: number; end: number; score: number }[] {
  return segments.map((s) => ({
    start: s.start,
    end: s.end,
    score: s.preds.find((p) => p.index === index)?.confidence ?? 0,
  }));
}

/** 声谱图里最明显的 k 个片段（置信度需超过阈值） */
export function strongestSegments(
  segments: BirdnetSegment[],
  index: number,
  { k = 3, min = 0.1 }: { k?: number; min?: number } = {},
): { start: number; end: number; score: number }[] {
  return segmentScores(segments, index)
    .filter((s) => s.score >= min)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

/** 繁体或英文俗名清理：BirdNET 中文标签缺译时会回落为英文 */
export function displayCommonName(p: Pick<BirdnetPred, 'commonName' | 'commonNameI18n'>, locale: 'zh' | 'en'): string {
  return locale === 'zh' ? p.commonNameI18n || p.commonName : p.commonName;
}

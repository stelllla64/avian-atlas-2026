import { z } from 'zod';
import type { IndexEntry } from './schema';

/** 识图模型返回的一条候选 */
export const VisionCandidateSchema = z.object({
  id: z.string(),
  confidence: z.number().min(0).max(1),
});

/** 识图模型应返回的 JSON 结构 */
export const VisionReplySchema = z.object({
  isBird: z.boolean(),
  guess: z.string().max(200).optional().nullable(),
  candidates: z.array(VisionCandidateSchema).max(10),
});
export type VisionReply = z.infer<typeof VisionReplySchema>;

/** /api/identify 的响应 */
export interface IdentifyResponse {
  isBird: boolean;
  /** 模型对照片的自由判断（可能不在图鉴中），英文俗名加拉丁名 */
  guess: string | null;
  results: { id: string; score: number }[];
}

/** 给识图模型的物种清单：每行 "id | English name | Latin name" */
export function speciesCatalog(entries: IndexEntry[]): string {
  return entries.map((e) => e.id + ' | ' + e.names.en + ' | ' + e.names.la).join('\n');
}

/** 识图提示词：要求模型只从清单里挑选，并输出 JSON */
export function visionPrompt(entries: IndexEntry[]): string {
  return [
    'You are an expert ornithologist. Identify the bird in the image.',
    'Step 1: decide whether the image shows a bird (photo, drawing or illustration all count).',
    'Step 2: give your own best identification as "English name (Latin name)" in "guess", even if it is not in the list.',
    'Step 3: pick up to 5 species from the list below that best match, most likely first, each with a confidence between 0 and 1.',
    'Use only ids that appear in the list. If the bird is clearly not in the list, give low confidences.',
    'Reply with JSON only, no markdown: {"isBird": boolean, "guess": string, "candidates": [{"id": string, "confidence": number}]}',
    '',
    'Species list (id | English name | Latin name):',
    speciesCatalog(entries),
  ].join('\n');
}

/** 从模型文本中取出 JSON 并校验；无法解析时返回 null */
export function parseVisionReply(text: string): VisionReply | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = VisionReplySchema.safeParse(JSON.parse(text.slice(start, end + 1)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');

/**
 * 把模型给出的候选对应回图鉴物种：先按 id，再按拉丁名或英文俗名兜底；
 * 丢弃清单外的条目并去重，保留前 k 个，按置信度降序。
 */
export function matchCandidates(reply: VisionReply, entries: IndexEntry[], k = 5): IdentifyResponse {
  const byId = new Map(entries.map((e) => [e.id, e.id]));
  const byName = new Map<string, string>();
  for (const e of entries) {
    byName.set(norm(e.names.la), e.id);
    byName.set(norm(e.names.en), e.id);
  }
  const seen = new Set<string>();
  const results: { id: string; score: number }[] = [];
  for (const c of [...reply.candidates].sort((a, b) => b.confidence - a.confidence)) {
    const id = byId.get(c.id) ?? byName.get(norm(c.id)) ?? byName.get(norm(c.id.replace(/-/g, ' ')));
    if (!id || seen.has(id)) continue;
    seen.add(id);
    results.push({ id, score: c.confidence });
    if (results.length >= k) break;
  }
  return { isBird: reply.isBird, guess: reply.guess?.trim() || null, results };
}

/** 首选结果置信度低于该值时，提示“可能不在本图鉴收录范围” */
export const LOW_CONFIDENCE = 0.5;

/** 首选结果置信度不足阈值时视为低置信 */
export function isLowConfidence(results: { score: number }[], threshold = LOW_CONFIDENCE): boolean {
  return results.length === 0 || results[0].score < threshold;
}

/** 按长边上限计算缩放后的尺寸（不放大） */
export function fitSize(width: number, height: number, max = 768): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= max || long === 0) return { width, height };
  const r = max / long;
  return { width: Math.round(width * r), height: Math.round(height * r) };
}

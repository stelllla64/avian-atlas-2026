import { z } from 'zod';
import { ChatAnswerSchema } from '@/lib/data/search';

/**
 * 问答接口的流式协议：服务器一行一个 JSON（NDJSON），浏览器边收边显示。
 * 这个文件同时被服务器和浏览器引用，不能引入只在服务器可用的模块。
 */

export const STEP_NAMES = [
  'searchSpecies',
  'getSpecies',
  'searchKnowledge',
  'highlightSpecies',
  'flyTo',
  'playMigration',
  'setFilter',
  'openSpecies',
  'switchView',
  'compareSpecies',
] as const;
export type StepName = (typeof STEP_NAMES)[number];

export const StepSchema = z.object({
  id: z.string(),
  name: z.enum(STEP_NAMES),
  /** 这一步在做什么的补充说明，例如物种名、地区名、检索词 */
  detail: z.string(),
  status: z.enum(['running', 'done', 'error']),
  /** 结果摘要，例如“找到 5 种” */
  result: z.string().optional(),
});
export type ChatStep = z.infer<typeof StepSchema>;

export const CitationSchema = z.object({
  n: z.number().int().min(1),
  passageId: z.string(),
  speciesId: z.string(),
  title: z.string(),
  text: z.string(),
  lang: z.enum(['zh', 'en']),
  source: z.object({ name: z.string(), url: z.string() }),
});
export type ChatCitation = z.infer<typeof CitationSchema>;

export const ChatFinalSchema = ChatAnswerSchema.extend({
  citations: z.array(CitationSchema).default([]),
  steps: z.array(StepSchema).default([]),
  /** 月度观测直接来自图鉴汇总，不经过模型或语义检索。 */
  observations: z.object({
    id: z.string(),
    months: z.array(z.number().int().min(1).max(12)).min(1).max(2),
    counts: z.array(z.number().int().nonnegative()).min(1).max(2),
    canMap: z.boolean(),
    gbifKey: z.number().int(),
  }).optional(),
  fallback: z.enum(['unconfigured', 'unavailable']).optional(),
  /** 实际使用的检索方式 */
  retrieval: z.enum(['hybrid', 'keyword', 'vector']).optional(),
  model: z.string().optional(),
  /** 被护栏拦下时的原因 */
  blocked: z.enum(['injection', 'offTopic']).optional(),
});
export type ChatFinal = z.infer<typeof ChatFinalSchema>;

export const ChatEventSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('meta'), mode: z.enum(['local', 'llm']), model: z.string().optional(), source: z.enum(['user', 'server']).optional() }),
  z.object({ t: z.literal('step'), step: StepSchema }),
  z.object({ t: z.literal('delta'), text: z.string() }),
  /** 丢弃已经显示的正文（模型先说了几句再去调用工具，或中途改用本地检索） */
  z.object({ t: z.literal('reset'), all: z.boolean().optional() }),
  z.object({ t: z.literal('final'), answer: ChatFinalSchema }),
  z.object({ t: z.literal('error'), message: z.string() }),
]);
export type ChatEvent = z.infer<typeof ChatEventSchema>;

export const ChatBodySchema = z.object({
  locale: z.enum(['zh', 'en']),
  /** 从图鉴或地图发问时，传入已选对象；服务端仍须按索引核验。 */
  focus: z.object({ id: z.string().max(100), month: z.number().int().min(0).max(12) }).optional(),
  /** local：不调用大模型，只用本地检索 */
  mode: z.enum(['auto', 'local']).default('auto'),
  messages: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(2000) }))
    .min(1)
    .max(20),
});
export type ChatBody = z.infer<typeof ChatBodySchema>;

/** 逐行解析 NDJSON 流 */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  const parse = (line: string): ChatEvent | null => {
    if (!line.trim()) return null;
    try {
      const r = ChatEventSchema.safeParse(JSON.parse(line));
      return r.success ? r.data : null;
    } catch {
      return null;
    }
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const ev = parse(buf.slice(0, nl));
      buf = buf.slice(nl + 1);
      if (ev) yield ev;
    }
  }
  const last = parse(buf + decoder.decode());
  if (last) yield last;
}

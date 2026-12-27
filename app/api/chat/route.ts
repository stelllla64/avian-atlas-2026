import { readIndex, readSpecies } from '@/lib/data/fsLoader';
import { runChat } from '@/lib/ai/engine';
import { ChatBodySchema, type ChatEvent } from '@/lib/ai/events';
import { chatModel } from '@/lib/ai/provider';
import { clientIp, LIMITS, rateLimit, tooMany } from '@/lib/ai/rateLimit';

/**
 * POST /api/chat：问答接口，流式返回（一行一个 JSON 事件）。
 * 顺序：限流 → 校验 → 输入护栏 → 大模型（工具调用 + RAG）→ 出错时退回本地检索。
 */
export async function POST(request: Request) {
  const limit = rateLimit('chat:' + clientIp(request), LIMITS.chat);
  const accept = request.headers.get('accept-language') ?? '';
  if (!limit.ok) return tooMany(limit, accept.startsWith('en') ? 'en' : 'zh');

  let body;
  try {
    const parsed = ChatBodySchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: 'invalid request' }, { status: 400 });
    body = parsed.data;
  } catch {
    return Response.json({ error: 'invalid json' }, { status: 400 });
  }

  // 流式响应开始后不在页面请求上下文里，这里用不依赖框架缓存的读取器
  const index = await readIndex();
  const resolved = chatModel(request);
  const encoder = new TextEncoder();
  const events = runChat(body, {
    entries: index.species,
    loadSpecies: readSpecies,
    resolved,
    signal: request.signal,
    onModelError: (summary) => console.error('chat model failed, falling back to local search:', summary),
    onToolError: (tool, summary) => console.error('chat tool failed:', tool, summary),
  });

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await events.next();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(JSON.stringify(value satisfies ChatEvent) + '\n'));
      } catch (err) {
        console.error('chat stream failed:', err instanceof Error ? err.name : 'unknown');
        const ev: ChatEvent = { t: 'error', message: 'internal error' };
        controller.enqueue(encoder.encode(JSON.stringify(ev) + '\n'));
        controller.close();
      }
    },
    async cancel() {
      await events.return(undefined);
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
      'X-RateLimit-Remaining': String(limit.remaining),
    },
  });
}

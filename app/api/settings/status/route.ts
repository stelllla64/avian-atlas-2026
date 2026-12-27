import { connection } from 'next/server';
import { chatModel, visionModel } from '@/lib/ai/provider';
import { clientIp, LIMITS, rateLimit, tooMany } from '@/lib/ai/rateLimit';
import { loadRagIndex } from '@/lib/rag/store';

/** GET /api/settings/status：站点默认用的是什么模型、RAG 索引是否就绪。不返回任何密钥或地址。 */
export async function GET(request: Request) {
  await connection();
  const limit = rateLimit('status:' + clientIp(request), LIMITS.status);
  if (!limit.ok) return tooMany(limit, (request.headers.get('accept-language') ?? '').startsWith('en') ? 'en' : 'zh');
  const chat = chatModel(null);
  const vision = visionModel(null);
  let rag: { passages: number; vectors: boolean; model: string } | null = null;
  try {
    const index = await loadRagIndex();
    rag = { passages: index.passages.length, vectors: Boolean(index.vectors), model: index.meta.model };
  } catch {
    rag = null;
  }
  return Response.json({
    chat: chat ? { model: chat.id, protocol: chat.protocol } : null,
    vision: vision ? { model: vision.id, protocol: vision.protocol } : null,
    rag,
    limits: LIMITS,
  });
}

import { generateText } from 'ai';
import { buildModel, describeError, isSafeBaseUrl, OUTPUT_TOKENS, UserModelSchema } from '@/lib/ai/provider';
import { clientIp, LIMITS, rateLimit, tooMany } from '@/lib/ai/rateLimit';

/**
 * POST /api/settings/test：用用户填写的地址、密钥和模型名发一条很短的消息，确认能连通。
 * 密钥只在这一次请求里使用，不保存、不写日志。
 */
export async function POST(request: Request) {
  const limit = rateLimit('settings:' + clientIp(request), LIMITS.settingsTest);
  if (!limit.ok) return tooMany(limit, (request.headers.get('accept-language') ?? '').startsWith('en') ? 'en' : 'zh');

  let cfg;
  try {
    const parsed = UserModelSchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ ok: false, error: 'invalid' }, { status: 400 });
    cfg = parsed.data;
  } catch {
    return Response.json({ ok: false, error: 'invalid' }, { status: 400 });
  }
  if (!isSafeBaseUrl(cfg.baseURL)) return Response.json({ ok: false, error: 'unsafe-url' }, { status: 400 });

  const started = Date.now();
  try {
    const result = await generateText({
      model: buildModel(cfg, 'test'),
      prompt: 'Reply with the single word: ok',
      maxOutputTokens: OUTPUT_TOKENS.test,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(25_000),
    });
    return Response.json({ ok: true, ms: Date.now() - started, model: cfg.model, sample: result.text.trim().slice(0, 40) });
  } catch (err) {
    // 上游的错误说明可能很长，只回传压缩后的一句话
    return Response.json({ ok: false, error: 'upstream', detail: describeError(err), ms: Date.now() - started });
  }
}

import { generateText } from 'ai';
import { loadIndex } from '@/lib/data/loader';
import { matchCandidates, parseVisionReply, visionPrompt, type IdentifyResponse } from '@/lib/data/identify';
import { describeError, visionModel } from '@/lib/ai/provider';
import { clientIp, LIMITS, rateLimit, tooMany } from '@/lib/ai/rateLimit';

const MAX_BYTES = 3 * 1024 * 1024;
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** 按文件头确认真的是图片，不只相信浏览器报的类型 */
function looksLikeImage(b: Uint8Array, type: string): boolean {
  if (type === 'image/jpeg') return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (type === 'image/png') return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  if (type === 'image/webp') return b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45;
  return false;
}

/** POST multipart/form-data，字段 image：用识图模型识别照片并对应到图鉴物种 */
export async function POST(req: Request) {
  const limit = rateLimit('identify:' + clientIp(req), LIMITS.identify);
  if (!limit.ok) return tooMany(limit, (req.headers.get('accept-language') ?? '').startsWith('en') ? 'en' : 'zh');

  const resolved = visionModel(req);
  if (!resolved) return Response.json({ error: 'not configured' }, { status: 503 });

  let file: File;
  try {
    const form = await req.formData();
    const f = form.get('image');
    if (!(f instanceof File)) return Response.json({ error: 'missing image' }, { status: 400 });
    file = f;
  } catch {
    return Response.json({ error: 'invalid form' }, { status: 400 });
  }
  if (!TYPES.has(file.type)) return Response.json({ error: 'unsupported type' }, { status: 400 });
  if (file.size === 0 || file.size > MAX_BYTES) return Response.json({ error: 'invalid size' }, { status: 400 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!looksLikeImage(bytes, file.type)) return Response.json({ error: 'unsupported type' }, { status: 400 });
  const { species } = await loadIndex();

  let text: string;
  try {
    const result = await generateText({
      model: resolved.model,
      temperature: 0,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: visionPrompt(species) },
            { type: 'file', data: bytes, mediaType: file.type },
          ],
        },
      ],
      maxRetries: 1,
      abortSignal: AbortSignal.timeout(60_000),
    });
    text = result.text;
  } catch (err) {
    console.error('vision model failed:', describeError(err));
    return Response.json({ error: 'upstream failed' }, { status: 502 });
  }

  // 输出护栏：模型的回复只按固定的 JSON 结构解析，并且只保留图鉴里存在的物种
  const reply = parseVisionReply(text);
  if (!reply) {
    console.error('vision model returned unparsable reply');
    return Response.json({ error: 'bad reply' }, { status: 502 });
  }
  const res: IdentifyResponse = matchCandidates(reply, species);
  return Response.json(res);
}

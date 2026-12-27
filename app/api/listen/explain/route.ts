import { generateText } from 'ai';
import { z } from 'zod';
import { safetyRules, sanitizeOutput } from '@/lib/ai/guard';
import { chatModel, describeError, OUTPUT_TOKENS } from '@/lib/ai/provider';
import { clientIp, LIMITS, rateLimit, tooMany } from '@/lib/ai/rateLimit';

/** 鸟名只允许文字、空格和少量标点，防止借名字字段夹带指令 */
const NAME = /^[\p{L}\p{M}\p{N} .,'’()·\-]+$/u;

const BodySchema = z.object({
  locale: z.enum(['zh', 'en']),
  species: z
    .array(
      z.object({
        name: z.string().min(1).max(80).regex(NAME),
        la: z.string().min(1).max(80).regex(NAME),
        confidence: z.number().min(0).max(1),
      }),
    )
    .min(1)
    .max(5),
});

type Body = z.infer<typeof BodySchema>;

function pct(c: number) {
  return Math.round(c * 100) + '%';
}

/** Template answer used when no model is configured or the call fails. */
function localExplain({ locale, species }: Body): string {
  const list = species.map((s) => `${s.name}（${s.la}）${pct(s.confidence)}`);
  if (locale === 'zh') {
    return [
      `候选：${list.join('、')}。`,
      species.length > 1
        ? '分辨时留意三点：音高是高是低、每声是单音还是成串、节奏是均匀还是越来越快。可以点开参考录音，对照频谱图里亮条的位置和形状。'
        : '可以点开参考录音，对照频谱图里亮条的位置和形状，确认音高和节奏是否一致。',
      '置信度低于 25% 时结果只作参考，换一段更清晰、背景更安静的录音会更准。',
    ].join('\n');
  }
  return [
    `Candidates: ${species.map((s) => `${s.name} (${s.la}) ${pct(s.confidence)}`).join(', ')}.`,
    species.length > 1
      ? 'To tell them apart, listen for pitch, whether each call is a single note or a series, and whether the rhythm is even or speeds up. Compare the bright bands on the spectrogram with the reference recordings.'
      : 'Play the reference recording and compare the bright bands on the spectrogram to check pitch and rhythm.',
    'Treat results under 25% as hints only. A cleaner recording with less background noise gives better results.',
  ].join('\n');
}

async function explainWithModel(body: Body, request: Request): Promise<string | null> {
  const resolved = chatModel(request);
  if (!resolved) return null;
  const zh = body.locale === 'zh';
  const system = zh
    ? '你是鸟类声音专家。用户上传了一段鸟叫，BirdNET 模型给出了候选物种和置信度。用简体中文写 120-200 字的说明：每种候选的叫声特点（音高、音节、节奏），以及它们之间最容易听出的区别。每个鸟名写成“中文名（拉丁学名）”。如果最高置信度低于 25%，提醒用户结果不确定。不要编造候选以外的物种，不要使用 Markdown 标题。'
    : 'You are a bird sound expert. A user uploaded a bird call and the BirdNET model returned candidate species with confidence scores. Write 80-140 words in English: the call of each candidate (pitch, notes, rhythm) and the easiest way to tell them apart by ear. Write each name as "common name (Latin name)". If the top confidence is under 25%, say the result is uncertain. Do not add species that are not in the list. No Markdown headings.';
  const prompt = body.species.map((s, i) => `${i + 1}. ${s.name} | ${s.la} | ${pct(s.confidence)}`).join('\n');

  const result = await generateText({
    model: resolved.model,
    system: system + '\n' + safetyRules(body.locale),
    prompt,
    maxOutputTokens: OUTPUT_TOKENS.explain,
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(45_000),
  });
  const text = result.text.trim();
  if (!text) console.error('listen explain: model returned no text, finish reason:', result.finishReason);
  return text ? sanitizeOutput(text).slice(0, 2000) : null;
}

export async function POST(request: Request) {
  const limit = rateLimit('explain:' + clientIp(request), LIMITS.explain);
  if (!limit.ok) return tooMany(limit, (request.headers.get('accept-language') ?? '').startsWith('en') ? 'en' : 'zh');

  let body: Body;
  try {
    const parsed = BodySchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: 'invalid request' }, { status: 400 });
    body = parsed.data;
  } catch {
    return Response.json({ error: 'invalid json' }, { status: 400 });
  }

  try {
    const text = await explainWithModel(body, request);
    if (text) return Response.json({ text, local: false });
  } catch (err) {
    console.error('listen explain failed, using local template:', describeError(err));
  }
  return Response.json({ text: localExplain(body), local: true });
}

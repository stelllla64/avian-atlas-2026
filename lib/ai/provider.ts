import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { LanguageModel } from 'ai';
import { z } from 'zod';
import { MODEL_HEADER, PROTOCOLS, type Protocol } from './clientConfig';

export { MODEL_HEADER, PROTOCOLS, type Protocol };

/**
 * 模型接入层：同时支持两种协议。
 * - openai：OpenAI 兼容接口（GPT、DeepSeek、通义千问、智谱、Kimi、豆包、硅基流动、各类中转站…）
 * - anthropic：Claude 原生 Messages 接口
 * 来源优先级：用户在“设置”里填写的自有接口 > 服务器环境变量。
 * 用户的密钥只保存在他自己的浏览器里，每次请求随请求头发来，服务器不落盘、不写日志。
 */

export const UserModelSchema = z.object({
  protocol: z.enum(PROTOCOLS).default('openai'),
  baseURL: z.url().max(300),
  apiKey: z.string().min(8).max(300),
  model: z.string().min(1).max(120),
});
export type UserModel = z.infer<typeof UserModelSchema>;

/** 禁止把请求转发到本机或内网地址，防止被当作跳板访问内部服务 */
export function isSafeBaseUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    const prod = process.env.NODE_ENV === 'production';
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && !prod)) return false;
    if (u.username || u.password) return false;
    const h = u.hostname.toLowerCase();
    if (prod) {
      if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h === '0.0.0.0') return false;
      if (h.startsWith('[')) return false; // IPv6 字面量一律不接受
      if (/^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(h)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** 从请求头读取用户自填的模型配置（base64 编码的 JSON） */
export function userModelFrom(request: Request): UserModel | null {
  const raw = request.headers.get(MODEL_HEADER);
  if (!raw || raw.length > 2000) return null;
  try {
    const json = JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
    const parsed = UserModelSchema.safeParse(json);
    if (!parsed.success || !isSafeBaseUrl(parsed.data.baseURL)) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

/**
 * 兼容不规范的 Claude 协议中转站：有的渠道返回“思考”内容块时漏掉了协议要求的 signature 字段，
 * 一次性返回（非流式）的响应会因此整个解析失败。这里在解析前把缺的字段补成空字符串。
 * 只处理 JSON 响应；流式响应和出错的响应原样放行。
 */
export async function patchAnthropicResponse(res: Response): Promise<Response> {
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('application/json')) return res;
  const raw = await res.text();
  let body = raw;
  try {
    const json = JSON.parse(raw) as { content?: unknown };
    if (Array.isArray(json.content)) {
      let changed = false;
      for (const block of json.content as Record<string, unknown>[]) {
        if (block?.type === 'thinking' && typeof block.signature !== 'string') {
          block.signature = '';
          changed = true;
        }
      }
      if (changed) body = JSON.stringify(json);
    }
  } catch {
    body = raw;
  }
  const headers = new Headers(res.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  return new Response(body, { status: res.status, statusText: res.statusText, headers });
}

const anthropicFetch: typeof fetch = async (input, init) => patchAnthropicResponse(await fetch(input, init));

/** 按协议创建模型实例 */
export function buildModel(cfg: UserModel, name = 'avian'): LanguageModel {
  const baseURL = cfg.baseURL.replace(/\/+$/, '');
  if (cfg.protocol === 'anthropic') {
    return createAnthropic({ baseURL, apiKey: cfg.apiKey, fetch: anthropicFetch })(cfg.model);
  }
  return createOpenAICompatible({ name, baseURL, apiKey: cfg.apiKey }).chatModel(cfg.model);
}

export type ModelSource = 'user' | 'server';
export interface ResolvedModel {
  model: LanguageModel;
  id: string;
  protocol: Protocol;
  source: ModelSource;
}

function envConfig(prefix: 'CHAT' | 'VISION'): UserModel | null {
  const baseURL = process.env[prefix + '_API_BASE_URL'];
  const apiKey = process.env[prefix + '_API_KEY'];
  const model = process.env[prefix + '_MODEL'];
  if (!baseURL || !apiKey || !model) return null;
  const protocol: Protocol = process.env[prefix + '_API_PROTOCOL'] === 'anthropic' ? 'anthropic' : 'openai';
  return { protocol, baseURL, apiKey, model };
}

function resolve(request: Request | null, order: ('CHAT' | 'VISION')[]): ResolvedModel | null {
  const user = request ? userModelFrom(request) : null;
  if (user) return { model: buildModel(user, 'user'), id: user.model, protocol: user.protocol, source: 'user' };
  for (const prefix of order) {
    const cfg = envConfig(prefix);
    if (cfg) return { model: buildModel(cfg, 'server'), id: cfg.model, protocol: cfg.protocol, source: 'server' };
  }
  return null;
}

/** 对话模型：用户配置 > CHAT_* > VISION_* */
export function chatModel(request: Request | null): ResolvedModel | null {
  return resolve(request, ['CHAT', 'VISION']);
}

/** 识图模型：用户配置 > VISION_* > CHAT_*（需要模型本身支持图片输入） */
export function visionModel(request: Request | null): ResolvedModel | null {
  return resolve(request, ['VISION', 'CHAT']);
}

/**
 * 输出额度。带“思考”的模型（如 deepseek-v4-pro、各家 reasoning 模型）会把思考过程也算进输出额度，
 * 额度太小时思考就把它用光，正文是空的。所以这里留得比正文实际需要的多得多；正文长度由提示词约束。
 */
export const OUTPUT_TOKENS = { chat: 4000, explain: 4000, test: 512 } as const;

/** 把上游错误压缩成不含密钥的一句话，用于日志和“测试连接” */
export function describeError(err: unknown): string {
  const e = err as { statusCode?: number; message?: string; name?: string } | null;
  const msg = (e?.message ?? String(err)).replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-***').replace(/Bearer\s+\S+/gi, 'Bearer ***');
  return ((e?.statusCode ? e.statusCode + ' ' : '') + msg).slice(0, 240);
}

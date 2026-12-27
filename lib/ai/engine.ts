import { stepCountIs, streamText } from 'ai';
import type { IndexEntry, Locale } from '@/lib/data/schema';
import { ChatActionSchema, findSpeciesMentions, type ChatAction, type SpeciesLoader } from '@/lib/data/search';
import { CitationBook, stripUnknownCitations, type RetrievalMode } from '@/lib/rag/retrieve';
import { stepDetail } from './describe';
import { STEP_NAMES, type ChatBody, type ChatEvent, type ChatFinal, type ChatStep, type StepName } from './events';
import { guardInput, safetyRules, sanitizeOutput } from './guard';
import { directLookup } from './direct';
import { localFlow } from './localFlow';
import { describeError, OUTPUT_TOKENS, type ResolvedModel } from './provider';
import { buildTools } from './tools';

/**
 * 问答引擎：护栏 → 大模型（流式 + 工具调用 + RAG 引用）→ 出错时退回本地检索。
 * 以事件流的形式产出，网页接口和评测脚本共用这一套逻辑。
 */

export interface ChatDeps {
  entries: IndexEntry[];
  loadSpecies: SpeciesLoader;
  /** 为 null 时只用本地检索 */
  resolved: ResolvedModel | null;
  signal?: AbortSignal;
  /** 模型出错时的回调（只记录不含密钥的摘要） */
  onModelError?: (summary: string) => void;
  /** 某个工具执行失败时的回调 */
  onToolError?: (tool: string, summary: string) => void;
}

const ACTION_NAMES = new Set(['highlightSpecies', 'flyTo', 'playMigration', 'setFilter', 'openSpecies', 'switchView', 'compareSpecies']);
const isStepName = (n: string): n is StepName => (STEP_NAMES as readonly string[]).includes(n);

export function systemPrompt(locale: Locale, count: number): string {
  const body =
    locale === 'zh'
      ? [
          `你是“羽迹”鸟类分布图鉴的助手，用简体中文回答，简洁、准确。图鉴收录 ${count} 种鸟。`,
          '工作方式：',
          '1. 先用 searchSpecies 找到物种并得到 id。需要事实时，用 getSpecies（单个物种的资料卡）或 searchKnowledge（按语义检索资料段落）。',
          '2. 资料段落带有编号 ref。回答里凡是来自段落的事实，都在句末用方括号标注编号，例如“丹顶鹤头顶有红色肉冠 [2]”。只能使用工具给出的编号，不要自己编号。',
          '3. 用户问在哪里、什么时候，或要求显示、播放、比较、筛选时，调用地图工具：highlightSpecies、flyTo、playMigration、setFilter、compareSpecies、switchView、openSpecies。问某种鸟在哪里时，先 highlightSpecies，再用 flyTo 飞到对应位置（资料里的航线坐标，没有就用 centroid）。',
          '4. 鸟名写成“中文名 拉丁学名”，例如“丹顶鹤 Grus japonensis”。',
          '5. 先正面回答用户问的问题本身，给出具体的名称、数字或地点；地图操作只是补充，不能代替回答。',
          '地图工具只准备建议，用户点击后才应用，不能声称已经移动或播放。',
          '6. 回答不超过 200 字，使用纯文本，不要用 Markdown 的标题、加粗或表格。',
        ]
      : [
          `You are the assistant of AvianAtlas, a bird distribution atlas with ${count} species. Answer in English, briefly and accurately.`,
          'How to work:',
          '1. Find species with searchSpecies to get ids. For facts, use getSpecies (fact sheet of one species) or searchKnowledge (semantic search over reference passages).',
          '2. Passages carry a ref number. Mark every fact taken from a passage with its number in square brackets at the end of the sentence, e.g. "The red-crowned crane has a red crown [2]". Only use numbers given by the tools.',
          '3. When the user asks where or when, or asks to show, play, compare or filter, call the map tools: highlightSpecies, flyTo, playMigration, setFilter, compareSpecies, switchView, openSpecies. For "where is this bird" questions, call highlightSpecies and then flyTo the matching place (route coordinates from the passages, or the centroid).',
          '4. Write bird names as "common name Latin name", e.g. "Red-crowned Crane Grus japonensis".',
          '5. Answer the question itself first with the specific name, number or place. Map actions are an addition, never a replacement for the answer.',
          'Map tools prepare suggestions only. The user must click to apply them. Never say they already ran.',
          '6. Keep answers under 130 words, plain text only: no Markdown headings, bold or tables.',
        ];
  return body.join('\n') + '\n' + safetyRules(locale);
}

/** 去掉 Markdown 记号和多余空行，页面按纯文本显示 */
export function cleanText(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/^#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*[-*][ \t]+/gm, '· ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function lastUser(body: ChatBody): string {
  return [...body.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
}

async function* llmFlow(body: ChatBody, deps: ChatDeps, resolved: ResolvedModel): AsyncGenerator<ChatEvent> {
  const { entries } = deps;
  const { locale } = body;
  const byId = new Map(entries.map((e) => [e.id, e]));
  const book = new CitationBook();
  const summaries = new Map<string, string>();
  const retrieval: { mode?: RetrievalMode } = {};
  const tools = buildTools({ entries, locale, loadSpecies: deps.loadSpecies, book, summaries, retrieval });

  const steps = new Map<string, ChatStep>();
  const actions: ChatAction[] = [];
  const ids: string[] = [];
  // 模型的一次回答可能分成几步：查资料 → 作答并操作地图 → 补一句说明。
  // 查资料那一步里说的话（如“我先查一下”）不算回答，其余各步的文字都保留。
  const kept: string[] = [];
  let cur = '';
  let lookedUp = false;
  let discarded = '';

  const timeout = AbortSignal.timeout(90_000);
  const result = streamText({
    model: resolved.model,
    system: systemPrompt(locale, entries.length),
    messages: body.messages,
    tools,
    stopWhen: stepCountIs(6),
    maxOutputTokens: OUTPUT_TOKENS.chat,
    maxRetries: 1,
    abortSignal: deps.signal ? AbortSignal.any([deps.signal, timeout]) : timeout,
    onError: () => {},
  });

  for await (const part of result.fullStream) {
    switch (part.type) {
      case 'text-delta':
        if (!cur && kept.length) yield { t: 'delta', text: '\n\n' };
        cur += part.text;
        yield { t: 'delta', text: part.text };
        break;
      case 'finish-step': {
        const said = cur.trim();
        if (said && lookedUp) {
          // 丢弃这一步的文字，把之前保留的内容重新显示出来
          discarded = said;
          yield { t: 'reset' };
          if (kept.length) yield { t: 'delta', text: kept.join('\n\n') };
        } else if (said) {
          kept.push(said);
        }
        cur = '';
        lookedUp = false;
        break;
      }
      case 'tool-input-start': {
        if (!isStepName(part.toolName)) break;
        const step: ChatStep = { id: part.id, name: part.toolName, detail: '', status: 'running' };
        steps.set(step.id, step);
        yield { t: 'step', step: { ...step } };
        break;
      }
      case 'tool-call': {
        if (!isStepName(part.toolName)) break;
        const args = (part.input ?? {}) as Record<string, unknown>;
        if (!ACTION_NAMES.has(part.toolName)) lookedUp = true;
        const step: ChatStep = steps.get(part.toolCallId) ?? { id: part.toolCallId, name: part.toolName, detail: '', status: 'running' };
        step.detail = stepDetail(part.toolName, args, byId, locale);
        steps.set(step.id, step);
        if (ACTION_NAMES.has(part.toolName)) {
          const parsed = ChatActionSchema.safeParse({ name: part.toolName, args });
          const a = parsed.success ? parsed.data : null;
          const valid =
            a !== null &&
            !('id' in a.args && !byId.has(a.args.id)) &&
            !(a.name === 'compareSpecies' && !a.args.ids.every((i) => byId.has(i)));
          if (a && valid) {
            actions.push(a);
            if ('id' in a.args) ids.push(a.args.id);
            if (a.name === 'compareSpecies') ids.push(...a.args.ids);
          } else {
            step.status = 'error';
            step.result = locale === 'zh' ? '参数无效，已忽略' : 'invalid arguments, ignored';
          }
        } else if (part.toolName === 'getSpecies' && typeof args.id === 'string' && byId.has(args.id)) {
          ids.push(args.id);
        }
        yield { t: 'step', step: { ...step } };
        break;
      }
      case 'tool-result': {
        const step = steps.get(part.toolCallId);
        if (!step || step.status === 'error') break;
        step.status = 'done';
        step.result = summaries.get(part.toolCallId);
        yield { t: 'step', step: { ...step } };
        break;
      }
      case 'tool-error': {
        deps.onToolError?.(part.toolName, describeError(part.error));
        const step = steps.get(part.toolCallId);
        if (!step) break;
        step.status = 'error';
        step.result = locale === 'zh' ? '调用失败' : 'failed';
        yield { t: 'step', step: { ...step } };
        break;
      }
      case 'error':
        throw part.error;
      case 'abort':
        throw new Error('aborted');
      default:
        break;
    }
  }

  if (cur.trim() && !lookedUp) kept.push(cur.trim());
  // 极少数情况下模型只在查资料那一步里说了话，这时用那段话，好过没有回答
  const text = kept.length ? kept.join('\n\n') : discarded;
  let content = stripUnknownCitations(cleanText(sanitizeOutput(text)), book.all().length);
  if (!content && !actions.length) throw new Error('empty answer');
  if (!content) content = locale === 'zh' ? '已准备好地图操作，请点击下方按钮确认。' : 'Map actions are ready. Click below to apply them.';
  const cited = book.cited(content);
  const citations = cited.length ? cited : book.all().slice(0, 3);
  for (const c of cited) ids.push(c.speciesId);
  // 回答里点名的鸟也配上物种卡片，方便直接点开核对
  for (const m of findSpeciesMentions(content, entries)) ids.push(m.id);

  const answer: ChatFinal = {
    mode: 'llm',
    content,
    speciesIds: [...new Set(ids)].slice(0, 8),
    actions,
    citations,
    steps: [...steps.values()],
    retrieval: retrieval.mode,
    model: resolved.id,
  };
  yield { t: 'final', answer };
}

export async function* runChat(body: ChatBody, deps: ChatDeps): AsyncGenerator<ChatEvent> {
  const { locale } = body;
  const question = lastUser(body);

  // 输入护栏：命中就直接给固定回复，不调用模型
  const names = deps.entries.flatMap((e) => Object.values(e.names));
  const verdict = guardInput(question, locale, { knownNames: names, followUp: body.messages.length > 1 });
  if (!verdict.ok) {
    yield { t: 'meta', mode: 'local' };
    yield { t: 'delta', text: verdict.reply };
    yield { t: 'final', answer: { mode: 'local', content: verdict.reply, speciesIds: [], actions: [], citations: [], steps: [], blocked: verdict.reason } };
    return;
  }

  const lookup = await directLookup(question, body, deps.entries, deps.loadSpecies);
  if ('answer' in lookup) {
    yield { t: 'meta', mode: 'local' };
    for (const step of lookup.answer.steps) yield { t: 'step', step };
    yield { t: 'delta', text: lookup.answer.content };
    yield { t: 'final', answer: lookup.answer };
    return;
  }

  const resolved = body.mode === 'local' ? null : deps.resolved;
  if (resolved) {
    yield { t: 'meta', mode: 'llm', model: resolved.id, source: resolved.source };
    try {
      yield* llmFlow(body, deps, resolved);
      return;
    } catch (err) {
      if (deps.signal?.aborted) return;
      deps.onModelError?.(describeError(err));
      yield { t: 'reset', all: true };
    }
  }

  yield { t: 'meta', mode: 'local' };
  for await (const ev of localFlow(lookup.question, locale, deps.entries, deps.loadSpecies)) {
    if (ev.t === 'final' && body.mode === 'auto') ev.answer.fallback = resolved ? 'unavailable' : 'unconfigured';
    yield ev;
  }
}

/** 把事件流收集成最终回答（评测脚本和 MCP 服务使用） */
export async function collectAnswer(events: AsyncGenerator<ChatEvent>): Promise<ChatFinal | null> {
  let final: ChatFinal | null = null;
  for await (const ev of events) if (ev.t === 'final') final = ev.answer;
  return final;
}

import { EN_MONTHS, mentionedEntries, readMonths, recordRequest, type RecordFocus } from '@/lib/data/journey';
import type { IndexEntry } from '@/lib/data/schema';
import { structuredAnswer, type SpeciesLoader } from '@/lib/data/search';
import type { ChatBody, ChatFinal, ChatStep } from './events';

/** 只使用当前地图选择或上一轮明确的对象；不跨过话题切换或多鸟比较向前猜测。 */
function priorFocus(body: ChatBody, entries: IndexEntry[]): RecordFocus | undefined {
  const selected = body.focus && entries.find((e) => e.id === body.focus?.id);
  if (selected) return { entry: selected, month: body.focus?.month };
  const history = body.messages.slice(0, -1);
  const asked = history.findLast((m) => m.role === 'user')?.content ?? '';
  const reply = history.at(-1)?.role === 'assistant' ? history.at(-1)?.content ?? '' : '';
  const names = mentionedEntries(asked, entries);
  const birds = names.length ? names : mentionedEntries(reply, entries);
  if (birds.length !== 1) return;
  const askedMonths = readMonths(asked);
  const months = [...new Set(askedMonths.length ? askedMonths : readMonths(reply))];
  return { entry: birds[0], month: months.length === 1 && months[0] >= 1 && months[0] <= 12 ? months[0] : undefined };
}

const simple = (content: string, steps: ChatStep[] = []): ChatFinal => ({
  mode: 'local', content, speciesIds: [], actions: [], citations: [], steps,
});

/** 数字和字段查询完全由图鉴核算，不调用模型。其他问题保留原有检索流程。 */
export async function directLookup(
  question: string, body: ChatBody, entries: IndexEntry[], loadSpecies: SpeciesLoader,
): Promise<{ answer: ChatFinal } | { question: string }> {
  const { locale } = body;
  const zh = locale === 'zh';
  const previous = priorFocus(body, entries);
  const request = recordRequest(question, entries, locale, previous);
  if (request && 'clarify' in request) return { answer: simple(request.clarify) };
  if (request) {
    const { entry, months } = request;
    const item = await loadSpecies(entry.id).catch(() => null);
    const step: ChatStep = { id: 'records', name: 'getSpecies', status: 'done', detail: entry.names[locale] };
    const counts = item ? months.map((m) => item.months[m - 1]) : [];
    if (!item || !counts.every((n) => Number.isSafeInteger(n) && n >= 0)) {
      const reason = zh ? '未读取到完整的月度记录，暂时无法核算。' : 'Monthly data are unavailable. No count was calculated.';
      return { answer: simple(reason, [{ ...step, status: 'error', result: reason }]) };
    }
    const number = (n: number) => n.toLocaleString('en-US');
    const month = (m: number) => zh ? m + '月' : EN_MONTHS[m];
    const source = months.map((m, i) => month(m) + ' ' + number(counts[i]) + (zh ? ' 条' : '')).join(zh ? '，' : ', ');
    step.result = (zh ? '图鉴月度记录 · ' : 'Atlas monthly records · ') + source;
    let difference = '';
    if (months.length === 2) {
      const delta = Math.abs(counts[0] - counts[1]);
      const higher = counts[0] > counts[1] ? 0 : 1;
      const a = month(months[higher]), b = month(months[1 - higher]);
      difference = delta
        ? zh ? a + '比' + b + '多 ' + number(delta) + ' 条。' : ' ' + a + ' had ' + number(delta) + ' more records than ' + b + '.'
        : zh ? '两个月记录数相同。' : ' Both months have the same count.';
    }
    const content = entry.names[locale] + (zh ? '的观测记录：' : ' observations: ') + source + (zh ? '。' : '.') + difference +
      (zh ? '\n观测记录受观测投入影响，不代表鸟的数量或种群增减。' : '\nRecording effort varies. These are not population estimates.');
    return { answer: {
      ...simple(content, [step]), speciesIds: [entry.id],
      observations: { id: entry.id, months, counts, canMap: months.every((m) => !!item.monthly?.[m]?.length), gbifKey: item.gbifKey },
    } };
  }

  // 非数字追问也可沿用唯一对象；新提到的鸟名永远优先。
  if (/它|这只鸟|这种鸟|该鸟|\b(?:it|its|this bird)\b/i.test(question) && !mentionedEntries(question, entries).length) {
    if (!previous) return { answer: simple(zh ? '你指的是哪一种鸟？请补充鸟名。' : 'Which bird do you mean? Please give its name.') };
    question = previous.entry.names[locale] + (zh ? '：' : ': ') + question;
  }
  const direct = structuredAnswer(question, entries, locale);
  if (!direct) return { question };
  const result = direct.speciesIds.length ? (zh ? '读取物种索引' : 'Read atlas index') : (zh ? '未找到匹配名称' : 'No matching name');
  const step: ChatStep = { id: 'index', name: 'searchSpecies', detail: question.slice(0, 40), status: 'done', result };
  return { answer: { ...simple(direct.content, [step]), ...direct } };
}

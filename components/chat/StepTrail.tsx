'use client';
import type { Locale } from '@/lib/data/schema';
import type { ChatFinal, ChatStep } from '@/lib/ai/events';
import { messagesFor } from '@/lib/i18n/messages';

/** 只列出本次实际发生的检索和准备的操作，地图建议不冒充已执行动作。 */
export function StepTrail({ steps, active, locale, retrieval }: {
  steps: ChatStep[];
  active: boolean;
  locale: Locale;
  retrieval?: ChatFinal['retrieval'];
}) {
  const t = messagesFor(locale).chat;
  if (!steps.length) return null;
  const zh = locale === 'zh';
  const running = active && steps.some((s) => s.status === 'running');
  const failed = steps.some((s) => s.status === 'error');
  return (
    <details className="min-w-0 rounded-lg border border-line/70 bg-paper-light/70 text-xs text-ink-soft" data-testid="step-trail">
      <summary className="px-3 py-2 cursor-pointer focus-ring rounded-lg leading-relaxed">
        <span className="font-medium text-teal">{running ? t.calling : t.processTitle}</span>
        <span className="ml-2">{steps.length} {zh ? '步' : 'steps'}</span>
        {retrieval && <span className="ml-2">{t.retrieval[retrieval]}</span>}
        {failed && <span className="ml-2 text-vermilion">{zh ? '部分步骤失败' : 'Some steps failed'}</span>}
      </summary>
      <ol className="space-y-2 border-t border-line/60 px-3 py-2 leading-relaxed break-words">
        {steps.map((s) => {
          const read = ['searchSpecies', 'getSpecies', 'searchKnowledge'].includes(s.name);
          const state = s.status === 'error' ? (zh ? '失败' : 'Failed') : s.status === 'running'
            ? (zh ? '处理中' : 'Working') : read ? (zh ? '已查询' : 'Checked') : (zh ? '建议' : 'Suggested');
          return (
            <li key={s.id}>
              <span className={s.status === 'error' ? 'text-vermilion' : 'text-teal'}>{state} · </span>
              {t.tool[s.name]}{s.detail && <span> · {s.detail}</span>}
              {s.result && <p className="text-ink-faint">{s.result}</p>}
            </li>
          );
        })}
      </ol>
    </details>
  );
}

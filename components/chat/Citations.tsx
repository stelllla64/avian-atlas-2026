'use client';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import type { IndexEntry, Locale } from '@/lib/data/schema';
import type { ChatCitation } from '@/lib/ai/events';
import { messagesFor } from '@/lib/i18n/messages';
import { BirdName } from '@/components/bird/BirdName';

/** 引用段落列表：每条对应正文里的一个编号，可展开查看原文并跳到出处 */
export function Citations({
  items,
  byId,
  locale,
  active,
  messageId,
}: {
  items: ChatCitation[];
  byId: Map<string, IndexEntry>;
  locale: Locale;
  /** 刚被点击的编号：自动展开并滚动到可见 */
  active: { n: number; tick: number } | null;
  messageId: string;
}) {
  const t = messagesFor(locale).chat;
  const refs = useRef(new Map<number, HTMLDetailsElement>());

  useEffect(() => {
    if (!active) return;
    const el = refs.current.get(active.n);
    if (!el) return;
    el.open = true;
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [active]);

  if (!items.length) return null;
  return (
    <section aria-label={t.citationsTitle} className="space-y-1.5" data-testid="citations">
      <h3 className="text-xs font-medium text-ink-faint">{t.citationsTitle}</h3>
      <ol className="space-y-1.5">
        {items.map((c) => {
          const entry = byId.get(c.speciesId);
          return (
            <li key={c.passageId}>
              <details
                id={'cite-' + messageId + '-' + c.n}
                ref={(el) => {
                  if (el) refs.current.set(c.n, el);
                  else refs.current.delete(c.n);
                }}
                className={
                  'rounded-lg border bg-paper-light/70 text-xs transition ' + (active?.n === c.n ? 'border-teal/70' : 'border-line/70')
                }
              >
                <summary className="flex min-w-0 cursor-pointer items-baseline gap-2 px-3 py-1.5 focus-ring rounded-lg">
                  <span className="shrink-0 rounded bg-teal/10 px-1.5 font-medium text-teal">{c.n}</span>
                  <span className="min-w-0 flex-1 truncate text-ink-soft">
                    {entry ? <BirdName names={entry.names} locale={locale} /> : c.title}
                    <span className="text-ink-faint"> · {c.text}</span>
                  </span>
                </summary>
                <div className="space-y-1.5 border-t border-line/60 px-3 py-2">
                  <blockquote lang={c.lang === 'zh' ? 'zh-CN' : 'en'} className="break-words leading-relaxed text-ink-soft">
                    {c.text}
                  </blockquote>
                  <p className="flex flex-wrap gap-x-3 gap-y-1 text-ink-faint">
                    <a href={c.source.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-teal focus-ring">
                      {t.citationSource}：{c.source.name} ↗
                    </a>
                    {entry && (
                      <Link href={'/' + locale + '/species/' + entry.id} className="underline underline-offset-2 hover:text-teal focus-ring">
                        {t.openSpecies} →
                      </Link>
                    )}
                  </p>
                </div>
              </details>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

'use client';
import { Fragment } from 'react';
import type { IndexEntry, Locale } from '@/lib/data/schema';
import { birdNameText } from '@/lib/i18n/birdName';
import { BirdName } from '@/components/bird/BirdName';

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 回答正文：把出现的鸟名换成带斜体拉丁名的组件，
 * 把 [1] [2] 这样的引用编号换成可以点击的小角标。
 */
export function RichText({
  text,
  entries,
  locale,
  citeCount = 0,
  onCite,
}: {
  text: string;
  entries: IndexEntry[];
  locale: Locale;
  citeCount?: number;
  onCite?: (n: number) => void;
}) {
  const named = entries
    .map((e) => ({ e, label: birdNameText(e.names, locale) }))
    .sort((a, b) => b.label.length - a.label.length);
  const byLabel = new Map(named.map((n) => [n.label, n.e]));
  const alternatives = [...named.map((n) => escapeRe(n.label)), '\\[\\d{1,2}\\]'];
  const parts = text.split(new RegExp('(' + alternatives.join('|') + ')'));
  return (
    <>
      {parts.map((p, i) => {
        const e = byLabel.get(p);
        if (e) return <BirdName key={i} names={e.names} locale={locale} />;
        const m = /^\[(\d{1,2})\]$/.exec(p);
        if (m) {
          const n = Number(m[1]);
          if (n < 1 || n > citeCount) return null;
          return (
            <button
              key={i}
              type="button"
              data-cite={n}
              onClick={() => onCite?.(n)}
              className="mx-0.5 inline-flex h-4 min-w-4 -translate-y-1 items-center justify-center rounded bg-teal/10 px-1 align-baseline text-[11px] font-medium leading-none text-teal hover:bg-teal hover:text-paper-light focus-ring"
              aria-label={(locale === 'zh' ? '查看引用 ' : 'Show reference ') + n}
            >
              {n}
            </button>
          );
        }
        return <Fragment key={i}>{p}</Fragment>;
      })}
    </>
  );
}

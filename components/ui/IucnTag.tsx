'use client';
import type { IucnCode } from '@/lib/data/schema';
import { IUCN_LABELS } from '@/lib/data/labels';
import type { Locale } from '@/lib/data/schema';

interface IucnTagProps {
  code: IucnCode;
  locale: Locale;
  compact?: boolean;
}

export function IucnTag({ code, locale, compact = false }: IucnTagProps) {
  const { zh, en, color, ink } = IUCN_LABELS[code];
  const label = locale === 'zh' ? zh : en;
  const abbr = locale === 'zh' ? code : code;
  
  return (
    <span
      className="inline-block px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap"
      style={{ backgroundColor: color, color: ink }}
      title={label}
      aria-label={`IUCN ${label}`}
    >
      {compact ? abbr : label}
    </span>
  );
}

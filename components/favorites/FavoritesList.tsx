'use client';
import { useEffect, useMemo } from 'react';
import Link from 'next/link';
import type { IndexEntry, Locale } from '@/lib/data/schema';
import { messagesFor } from '@/lib/i18n/messages';
import { fmt } from '@/lib/i18n/dictionary';
import { MapLink } from '@/components/layout/Journey';
import { SpeciesCard } from '@/components/ui/SpeciesCard';
import { Button } from '@/components/ui/Button';
import { useFavoritesStore } from '@/stores/favoritesStore';

/** 观鸟清单页：读取本机收藏，按加入时间倒序展示 */
export function FavoritesList({ species, locale }: { species: IndexEntry[]; locale: Locale }) {
  const t = messagesFor(locale).favorites;
  const { items, loaded, hydrate, remove, clear } = useFavoritesStore();
  useEffect(() => {
    void hydrate();
  }, [hydrate]);
  const byId = useMemo(() => new Map(species.map((s) => [s.id, s])), [species]);
  const list = items.map((r) => byId.get(r.id)).filter((s): s is IndexEntry => Boolean(s));

  if (!loaded) return <p className="text-sm text-ink-faint">{t.loading}</p>;
  if (list.length === 0) {
    return (
      <div className="paper-card p-8 text-center space-y-3" data-testid="favorites-empty">
        <p className="hand text-2xl">{t.empty}</p>
        <p className="text-sm text-ink-soft">{t.emptyHint}</p>
        <Link href={'/' + locale + '/atlas'} className="inline-block text-teal underline underline-offset-4 focus-ring">
          {t.browse}
        </Link>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-ink-soft" data-testid="favorites-count">{fmt(t.count, { count: list.length })}</p>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            if (window.confirm(t.clearConfirm)) void clear();
          }}
        >
          {t.clear}
        </Button>
      </div>
      <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        {list.map((s) => (
          <li key={s.id} className="relative gallery-entry">
            <SpeciesCard carry species={s} locale={locale} />
            <MapLink locale={locale} entry={s}/>
            <button
              type="button"
              onClick={() => void remove(s.id)}
              className="absolute top-2 right-2 paper-card rounded-full w-8 h-8 text-sm hover:text-vermilion focus-ring"
              aria-label={t.remove}
              title={t.remove}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <p className="text-xs text-ink-faint">{t.note}</p>
    </div>
  );
}

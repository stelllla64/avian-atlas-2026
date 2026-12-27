'use client';
import Link from 'next/link';
import type {Locale} from '@/lib/data/schema';
import { useEffect } from 'react';
import { Button } from '@/components/ui/Button';
import { useFavoritesStore } from '@/stores/favoritesStore';

/** 加入 / 移出观鸟清单 */
export function FavoriteButton({ id, addLabel, savedLabel,locale }: { locale:Locale; id: string; addLabel: string; savedLabel: string }) {
  const hydrate = useFavoritesStore((s) => s.hydrate);
  const saved = useFavoritesStore((s) => s.items.some((r) => r.id === id));
  const toggle = useFavoritesStore((s) => s.toggle);
  useEffect(() => {
    void hydrate();
  }, [hydrate]);
  return (
    <><Button
      variant={saved ? 'primary' : 'secondary'}
      size="sm"
      aria-pressed={saved}
      data-testid="favorite-toggle"
      onClick={() => void toggle(id)}
    >
      {saved ? '★ ' + savedLabel : '☆ ' + addLabel}
    </Button>
    {saved&&<Link className="field-link" href={'/'+locale+'/favorites'}>{locale==='zh'?'查看清单':'View list'} →</Link>}</>
  );
}

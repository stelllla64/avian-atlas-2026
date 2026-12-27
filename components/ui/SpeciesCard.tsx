'use client';
import Link from 'next/link';
import { ViewTransition, type ReactNode } from 'react';
import type { IndexEntry, Locale } from '@/lib/data/schema';
import { FieldIcon } from './FieldIcon';
import { BirdName } from '@/components/bird/BirdName';
import { IucnTag } from '@/components/ui/IucnTag';
import { MiniMap } from '@/components/ui/MiniMap';
import { birdNameText } from '@/lib/i18n/birdName';

interface SpeciesCardProps {
  species: IndexEntry;
  locale: Locale;
  layout?: 'grid' | 'compact';
  /** 提供时卡片变为按钮（例如在地图上选中）；否则跳转到物种页 */
  onClick?: () => void;
  onMap?:()=>void;
  active?: boolean;
  /** 仅在本屏该图版唯一时启用共用元素过渡。 */
  carry?: boolean;
}

export function SpeciesCard({ species, locale, layout = 'grid', onClick, onMap, carry = false, active = false }: SpeciesCardProps) {
  const { names, iucn, mini, illustration, thumb, id } = species;
  const img = illustration ?? thumb ?? '/placeholder.svg';
  const alt = birdNameText(names, locale);
  const ring = active ? ' ring-2 ring-teal' : '';

  const plate = (children: ReactNode) => carry || onMap ? (
    <ViewTransition name={'illustration-'+id} share="shared-bird" default="none">{children}</ViewTransition>
  ) : children;

  const body =
    layout === 'compact' ? (
      <>
        {plate(
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt={alt} loading="lazy" className="w-14 h-14 object-cover rounded-md flex-shrink-0 bg-paper-deep" />
        )}
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium leading-snug line-clamp-2">
            <BirdName names={names} locale={locale} />
          </div>
          <div className="mt-1">
            <IucnTag code={iucn} locale={locale} compact />
          </div>
        </div>
        <MiniMap hex={mini} className="w-12 h-6 flex-shrink-0" />
      </>
    ) : (
      <>
        {plate(
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt={alt} loading="lazy" className="w-full aspect-square object-cover rounded-md bg-paper-deep" />
        )}
        <div className="flex flex-col gap-2">
          <div className="text-base font-medium leading-snug">
            <BirdName names={names} locale={locale} />
          </div>
          <div className="flex items-center justify-between gap-2">
            <IucnTag code={iucn} locale={locale} />
            <MiniMap hex={mini} className="w-12 h-6" />
          </div>
        </div>
      </>
    );

  const cls =
    (layout==='grid'?'watercolour-grid ':'watercolour-compact ')+
    (layout === 'compact' ? 'paper-card p-2.5 flex items-center gap-3' : 'paper-card p-3 flex flex-col gap-3') +
    ' rounded-[var(--radius-card)] hover:-translate-y-0.5 hover:shadow-lg transition text-left w-full' +
    ring;

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cls} aria-pressed={active}>
        {body}
      </button>
    );
  }
  const link=(
    <Link prefetch={false} href={'/' + locale + '/species/' + id} className={cls}>
      {body}
    </Link>
  );
  return onMap?<div className="gallery-entry">{link}<button type="button" onClick={onMap} className="field-link"><FieldIcon name="map" size={16}/>{locale==='zh'?'看分布':'Range'}</button></div>:link;
}

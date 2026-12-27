'use client';
import type { IndexEntry, Locale } from '@/lib/data/schema';
import { SpeciesCard } from '@/components/ui/SpeciesCard';
import { messagesFor } from '@/lib/i18n/messages';

interface SpeciesListProps {
  /** 已经筛选好的物种 */
  species: IndexEntry[];
  locale: Locale;
  gallery?: boolean;
  activeId?: string | null;
  onSpeciesClick?: (id: string) => void;
  layout?: 'grid' | 'compact';
}

export function SpeciesList({ species, locale, gallery, activeId = null, onSpeciesClick, layout = 'grid' }: SpeciesListProps) {
  if (species.length === 0) {
    return <p className="paper-card p-6 text-center text-ink-soft">{messagesFor(locale).atlas.noResult}</p>;
  }
  const cls =
    layout === 'compact'
      ? 'space-y-2'
      : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4';
  return (
    <div className={cls}>
      {species.map((sp) => (
        <SpeciesCard
          key={sp.id}
          species={sp}
          locale={locale}
          layout={layout}
          active={sp.id === activeId}
          onClick={!gallery && onSpeciesClick ? () => onSpeciesClick(sp.id):undefined}
          onMap={gallery ? ()=>onSpeciesClick?.(sp.id) : undefined}
        />
      ))}
    </div>
  );
}

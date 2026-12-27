'use client';
import { useJourney } from '@/stores/journeyStore';
import { AskButton } from '@/components/chat/AskButton';
import { AppliedMap,GlobeBoundary,SmallFilters,useMapArrival,ShareMap } from './FieldMapBits';
import {FieldIcon} from '@/components/ui/FieldIcon';
import { ViewTransition, useMemo, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import type { IndexEntry, Locale, Species } from '@/lib/data/schema';
import { filterSpecies } from '@/lib/data/filter';
import { useFilterStore } from '@/stores/filterStore';
import { useMapStore } from '@/stores/mapStore';
import { messagesFor } from '@/lib/i18n/messages';
import { fmt } from '@/lib/i18n/dictionary';
import { FilterPanel } from '@/components/map/FilterPanel';
import { FlatMap } from '@/components/map/FlatMap';
import { MigrationControl } from '@/components/map/MigrationControl';
import { SpeciesList } from '@/components/atlas/SpeciesList';
import { BirdName } from '@/components/bird/BirdName';
import { IucnTag } from '@/components/ui/IucnTag';
import { BUTTON_BASE, BUTTON_SIZES, BUTTON_VARIANTS } from '@/components/ui/Button';

function GlobeLoading({ locale }: { locale: Locale }) {
  return (
    <div className="w-full aspect-[96/50] paper-card rounded-[var(--radius-card)] grid place-items-center text-ink-soft">
      {messagesFor(locale).atlas.globeLoading}
    </div>
  );
}

const Globe3D = dynamic(() => import('@/components/map/Globe3D'), { ssr: false, loading: () => null });

interface AtlasShellProps {
  species: IndexEntry[];
  locale: Locale;
}

export function AtlasShell({ species, locale }: AtlasShellProps) {
  const t = messagesFor(locale);
  useMapArrival(species);
  const album=useJourney(s=>s.atlasList);
  const iucn = useFilterStore((s) => s.iucn);
  const realms = useFilterStore((s) => s.realms);
  const families = useFilterStore((s) => s.families);
  const migratory = useFilterStore((s) => s.migratory);
  const keyword = useFilterStore((s) => s.keyword);
  const view = useMapStore((s) => s.view);
  const switchView = useMapStore((s) => s.switchView);
  const selectedId = useMapStore((s) => s.highlightedSpeciesId);
  const highlightSpecies = useMapStore((s) => s.highlightSpecies);
  const flyTo = useMapStore((s) => s.flyTo);
  const stopMigration = useMapStore((s) => s.stopMigration);

  const filtered = useMemo(
    () => filterSpecies(species, { iucn, realms, families, migratory, keyword }),
    [species, iucn, realms, families, migratory, keyword],
  );

  const selectedEntry = useMemo(() => species.find((s) => s.id === selectedId) ?? null, [species, selectedId]);

  const detailQuery = useQuery({
    queryKey: ['species', selectedId],
    enabled: Boolean(selectedId),
    staleTime: Infinity,
    queryFn: async (): Promise<Species> => {
      const res = await fetch('/data/species/' + selectedId + '.json');
      if (!res.ok) throw new Error(String(res.status));
      return (await res.json()) as Species;
    },
  });
  const detail = detailQuery.data && detailQuery.data.id === selectedId ? detailQuery.data : null;

  const select = (id: string | null) => {
    const m=useMapStore.getState();
    useJourney.setState({atlasList:false,lastAnswer:null,undo:null});
    m.setCurrentMonth(0);m.stopMigration();
    if (!id) {
      highlightSpecies(null);
      stopMigration();
      return;
    }
    highlightSpecies(id);
    const entry = species.find((s) => s.id === id);
    if (entry) flyTo(entry.centroid[0], entry.centroid[1], 3);
  };

  const linkCls = BUTTON_BASE + ' ' + BUTTON_VARIANTS.primary + ' ' + BUTTON_SIZES.sm;

  return (
    <div className="atlas-shell grid grid-cols-1 lg:grid-cols-[262px_1fr] gap-6">
      <aside className="paper-card p-4 rounded-[var(--radius-card)] h-fit lg:sticky lg:top-20 max-h-[calc(100vh-6rem)] overflow-y-auto scrollbar-thin">
        <FilterPanel locale={locale} allSpecies={species} />
      </aside>

      <div className="atlas-content min-w-0">
        <div className="atlas-tools flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label={t.atlas.title} className="atlas-tabs">
            <button type="button" role="tab" aria-selected={album} onClick={()=>{stopMigration();useJourney.setState({atlasList:true})}}><FieldIcon name="book" size={16}/>{locale==='zh'?'图鉴':'Gallery'}</button>
            {(['2d', '3d'] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={!album && view===v}
                onClick={() => {useJourney.setState({atlasList:false});switchView(v)}}
              >
                <FieldIcon name={v==='2d'?'map':'globe'} size={16}/>
                {v === '2d' ? t.atlas.view2d : t.atlas.view3d}
              </button>
            ))}
          </div>
          <SmallFilters locale={locale} all={species}/>
          <p className="text-sm text-ink-soft" aria-live="polite">
            {fmt(t.atlas.results, { n: filtered.length })}
          </p>
        </div>

        <AppliedMap locale={locale}/>
        {!album&&<>
        {selectedEntry && (
          <div className="atlas-focus paper-card" data-testid="atlas-focus">
            <ViewTransition name={'illustration-'+selectedEntry.id} share="shared-bird" default="none">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={selectedEntry.illustration ?? selectedEntry.thumb ?? '/placeholder.svg'}
              alt=""
              className="w-16 h-16 rounded-md object-cover bg-paper-deep"
            />
            </ViewTransition>
            <div className="flex-1 min-w-48">
              <div className="text-xs text-ink-faint">{t.atlas.selected}</div>
              <div className="text-lg font-medium">
                <BirdName names={selectedEntry.names} locale={locale} />
              </div>
              <div className="mt-1">
                <IucnTag code={selectedEntry.iucn} locale={locale} />
              </div>
            </div>
            <div className="focus-actions">
              <Link href={'/' + locale + '/species/' + selectedEntry.id} className={linkCls}>
                {t.common.viewDetail}
              </Link>
              <AskButton locale={locale} entry={selectedEntry} />
              <ShareMap entry={selectedEntry} locale={locale} />
              <button type="button" className="field-link" onClick={()=>select(null)} aria-label={t.atlas.clear} title={t.atlas.clear}><FieldIcon name="close"/></button>
            </div>
          </div>
        )}

        {view === '2d' ? (
          <FlatMap species={filtered} detail={detail} selectedId={selectedId} onSelect={select} locale={locale} />
        ) : (
          <GlobeBoundary locale={locale}><GlobeFrame locale={locale}>
            <Globe3D species={filtered} detail={detail} selectedId={selectedId} onSelect={select} locale={locale} />
          </GlobeFrame></GlobeBoundary>
        )}

        <MigrationControl locale={locale} selectedId={selectedId} detail={detail}/>
        {detailQuery.isError&&<button type="button" className="field-link" onClick={()=>void detailQuery.refetch()}>{locale==='zh'?'未读到分布，重新加载':'Reload range'}</button>}
        </>}
        <section className="atlas-browse">
          <h2 className="hand text-2xl mb-3">{t.atlas.list}</h2>
          <SpeciesList
            species={filtered}
            locale={locale}
            activeId={selectedId}
            gallery={album}
            onSpeciesClick={(id) => {
              select(!album && id === selectedId ? null : id);
              if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </section>
      </div>
    </div>
  );
}

function GlobeFrame({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <div className="atlas-globe relative w-full aspect-[96/50] paper-card rounded-[var(--radius-card)] overflow-hidden bg-paper-light">
      <div className="absolute inset-0">
        <GlobeLoading locale={locale} />
      </div>
      <div className="absolute inset-0">{children}</div>
    </div>
  );
}

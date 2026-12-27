'use client';
import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { FilterPanel } from '@/components/map/FilterPanel';
import { FieldIcon } from '@/components/ui/FieldIcon';
import { parseFocus, mapPath } from '@/lib/data/journey';
import { focusBird, restore, filters, useJourney, undoMap } from '@/stores/journeyStore';
import { useMapStore } from '@/stores/mapStore';
import { useFilterStore } from '@/stores/filterStore';
import { useAssistantStore } from '@/stores/assistantStore';
import { messagesFor } from '@/lib/i18n/messages';
import type { IndexEntry, Locale } from '@/lib/data/schema';

export function useMapArrival(species: IndexEntry[]) {
  useEffect(() => {
    const enter = () => {
      const back = useJourney.getState().restoreMap;
      if (back) {
        restore(back);
        useJourney.setState({ restoreMap: null });
        return;
      }
      const { bird, month, view, group } = parseFocus(location.search, species);
      if (bird) {
        focusBird(bird, month, view);
        useJourney.setState({ lastAnswer: null, undo: null });
      } else if (group) {
        const previous = filters();
        if (previous.iucn.length !== 1 || previous.iucn[0] !== group) {
          useJourney.setState({ restoreFilters: previous });
        }
        useMapStore.getState().highlightSpecies(null);
        useMapStore.getState().stopMigration();
        useMapStore.getState().setCurrentMonth(0);
        useFilterStore.getState().reset();
        useFilterStore.setState({ iucn: [group] });
        useJourney.setState({ atlasList: false, undo: null, lastAnswer: null });
      }
    };
    enter();
    // 只更新来自物种/月份深链的页面。不为每一次拖动月历增添后退记录。
    const hasFocusLink = new URLSearchParams(location.search).has('bird');
    let timer = 0;
    const sync = () => {
      if (!hasFocusLink || !location.pathname.endsWith('/atlas') || location.hash === '#ask') return;
      const { highlightedSpeciesId: id, view, currentMonth } = useMapStore.getState();
      const locale = location.pathname.startsWith('/en/') ? 'en' : 'zh';
      const next = id ? mapPath(locale, id, currentMonth, view) : location.pathname;
      if (next !== location.pathname + location.search) history.replaceState(null, '', next + location.hash);
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(sync, 120);
    };
    const unsubscribe = useMapStore.subscribe((m, prev) => {
      if (
        m.currentMonth !== prev.currentMonth ||
        m.view !== prev.view ||
        m.highlightedSpeciesId !== prev.highlightedSpeciesId
      )
        schedule();
    });
    window.addEventListener('popstate', schedule);
    schedule();
    return () => {
      window.removeEventListener('popstate', schedule);
      window.clearTimeout(timer);
      unsubscribe();
      useMapStore.getState().stopMigration();
    };
  }, [species]);
}
export function SmallFilters({ locale, all }: { locale: Locale; all: IndexEntry[] }) {
  const d = useRef<HTMLDialogElement>(null);
  const t = messagesFor(locale);
  return (
    <div className="small-filters">
      <button className="field-secondary" type="button" onClick={() => d.current?.showModal()}>
        <FieldIcon name="filter" size={16} />
        {t.filter.title}
      </button>
      <dialog
        ref={d}
        className="filter-sheet"
        aria-label={t.filter.title}
        onClick={(e) => {
          if (e.target === d.current) d.current.close();
        }}
      >
        <div className="sheet-paper">
          <button
            className="close-sheet"
            type="button"
            onClick={() => d.current?.close()}
            aria-label={t.common.close}
          >
            <FieldIcon name="close" />
          </button>
          <FilterPanel locale={locale} allSpecies={all} />
          <button className="field-action" onClick={() => d.current?.close()} type="button">
            {locale === 'zh' ? '查看结果' : 'See results'}
          </button>
        </div>
      </dialog>
    </div>
  );
}

export function AppliedMap({ locale }: { locale: Locale }) {
  const zh = locale === 'zh';
  const last = useJourney((s) => s.lastAnswer);
  const undo = useJourney((s) => s.undo);
  const previous = useJourney((s) => s.restoreFilters);
  if (!previous && !last) return null;
  return (
    <div className="map-notice">
      {previous && (
        <button
          type="button"
          className="field-link"
          onClick={() => {
            useMapStore.getState().highlightSpecies(null);
            useMapStore.getState().stopMigration();
            useFilterStore.setState(previous);
            useJourney.setState({ restoreFilters: null, undo: null });
          }}
        >
          <FieldIcon name="filter" size={15} />
          {zh ? '恢复之前的筛选' : 'Restore filters'}
        </button>
      )}
      {last && (
        <>
          <button
            type="button"
            className="field-link"
            onClick={() => {
              useJourney.setState({ draft: '' });
              useAssistantStore.setState({ panelOpen: true });
            }}
          >
            <FieldIcon name="chat" size={16} />
            {zh ? '返回回答' : 'Back to answer'}
          </button>
          {undo && (
            <button type="button" className="field-link" data-testid="undo-map" onClick={undoMap}>
              <FieldIcon name="repeat" size={15} />
              {zh ? '撤销本次地图操作' : 'Undo map change'}
            </button>
          )}
        </>
      )}
    </div>
  );
}

export function ShareMap({ entry, locale }: { entry: IndexEntry; locale: Locale }) {
  const [ok, mark] = useState(false);
  const label = locale === 'zh' ? '复制地图链接' : 'Copy map link';
  return (
    <button
      className="field-link copy-map"
      type="button"
      title={label}
      aria-label={label}
      onClick={async () => {
        const m = useMapStore.getState();
        const url = location.origin + mapPath(locale, entry.id, m.currentMonth, m.view);
        try {
          await navigator.clipboard.writeText(url);
          mark(true);
          window.setTimeout(() => mark(false), 2000);
        } catch {
          window.prompt(label, url);
        }
      }}
    >
      {ok ? (
        locale === 'zh' ? (
          '已复制'
        ) : (
          'Copied'
        )
      ) : (
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          stroke="currentColor"
          fill="none"
          strokeWidth="1.6"
          aria-hidden
        >
          <path d="M9 14a5 5 0 0 0 7-.3l4-4a5 5 0 0 0-7-7l-2 2M15 10a5 5 0 0 0-7 .3l-4 4a5 5 0 1 0 7 7l2-2M8 16l8-8" />
        </svg>
      )}
    </button>
  );
}
export class GlobeBoundary extends Component<{ children: ReactNode; locale: Locale }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="map-fallback">
        <p>{this.props.locale === 'zh' ? '当前设备无法绘制立体地球。' : '3D is unavailable on this device.'}</p>
        <button type="button" className="field-action" onClick={() => useMapStore.getState().switchView('2d')}>
          {messagesFor(this.props.locale).atlas.view2d}
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}

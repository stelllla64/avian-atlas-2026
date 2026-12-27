import { create } from 'zustand';
import type { FilterState } from './filterStore';
import { useFilterStore } from './filterStore';
import type { MapViewState } from './mapStore';
import { useMapStore } from './mapStore';
import type { IndexEntry } from '@/lib/data/schema';
import { filterSpecies } from '@/lib/data/filter';

export interface MapSnapshot {
  map: MapViewState;
  filters: FilterState;
}
export interface Stop {
  path: string;
  scroll: number;
  atlas?: MapSnapshot;
  panel?: boolean;
  label?: string;
}
interface Journey {
  trail: Stop[];
  pendingSample: string | null;
  heroId: string;
  field: boolean;
  atlasList: boolean;
  restoreFilters: FilterState | null;
  restoreMap: MapSnapshot | null;
  undo: { before: MapSnapshot; id: string } | null;
  lastAnswer: string | null;
  panelBird: IndexEntry | null;
  draft: string;
  quizLabel: string;
  userTask: 'recording' | 'processing' | null;
}

export const useJourney = create<Journey>(() => ({
  trail: [],
  pendingSample: null,
  heroId: 'alcedo-atthis',
  field: false,
  atlasList: false,
  restoreFilters: null,
  restoreMap: null,
  undo: null,
  lastAnswer: null,
  panelBird: null,
  draft: '',
  quizLabel: '',
  userTask: null,
}));

export function filters(): FilterState {
  const { iucn, realms, families, migratory, keyword } = useFilterStore.getState();
  return { iucn, realms, families, migratory, keyword };
}
export function snapshot(): MapSnapshot {
  const { view, latitude, longitude, zoom, highlightedSpeciesId, currentMonth } = useMapStore.getState();
  return {
    map: {
      view,
      latitude,
      longitude,
      zoom,
      highlightedSpeciesId,
      currentMonth,
      isPlaying: false,
      playingMigrationSpeciesId: null,
    },
    filters: filters(),
  };
}
export function restore(s: MapSnapshot) {
  useFilterStore.setState(s.filters);
  useMapStore.setState(s.map);
}
export function undoMap() {
  const u = useJourney.getState().undo;
  if (!u) return;
  restore(u.before);
  useJourney.setState({ undo: null, restoreFilters: null, atlasList: false });
}
export function matchFilters(entry: IndexEntry) {
  const previous = filters();
  if (!filterSpecies([entry], previous).length) {
    useJourney.setState({ restoreFilters: previous });
    useFilterStore.getState().reset();
  }
}
export function focusBird(entry: IndexEntry, month = 0, view?: '2d' | '3d') {
  const m = useMapStore.getState();
  matchFilters(entry);
  useJourney.setState({ atlasList: false });
  m.stopMigration();
  if (m.highlightedSpeciesId !== entry.id) m.flyTo(entry.centroid[0], entry.centroid[1], 3);
  m.highlightSpecies(entry.id);
  m.setCurrentMonth(month);
  if (view) m.switchView(view);
}

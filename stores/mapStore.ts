import { create } from 'zustand';

export interface MapViewState {
  view: '2d' | '3d';
  latitude: number;
  longitude: number;
  zoom: number;
  /** 突出显示的物种 id，用于导航 */
  highlightedSpeciesId: string | null;
  /** 当前播放的迁徙航线物种 id */
  playingMigrationSpeciesId: string | null;
  /** 0 表示全年分布，1-12 为逐月数据 */
  currentMonth: number;
  isPlaying: boolean;
}

interface MapViewActions {
  switchView: (view: '2d' | '3d') => void;
  setFocus: (lat: number, lng: number, zoom: number) => void;
  flyTo: (lat: number, lng: number, zoom?: number) => void;
  highlightSpecies: (id: string | null) => void;
  setCurrentMonth: (m: number) => void;
  startMigration: (speciesId: string) => void;
  stopMigration: () => void;
}

export const useMapStore = create<MapViewState & MapViewActions>((set) => ({
  view: '2d',
  latitude: 20,
  longitude: 100,
  zoom: 2,
  highlightedSpeciesId: null,
  playingMigrationSpeciesId: null,
  currentMonth: 0,
  isPlaying: false,
  
  switchView: (view) => set({ view }),
  setFocus: (latitude, longitude, zoom) => set({ latitude, longitude, zoom }),
  flyTo: (lat, lng, zoom = 4) => set({ latitude: lat, longitude: lng, zoom }),
  highlightSpecies: (id) => set({ highlightedSpeciesId: id }),
  setCurrentMonth: (m) => set({ currentMonth: Math.max(0, Math.min(12, Math.round(m))) }),
  startMigration: (speciesId) => set((s) => ({ playingMigrationSpeciesId: speciesId, currentMonth: s.currentMonth || 1, isPlaying: true })),
  stopMigration: () => set({ playingMigrationSpeciesId: null, isPlaying: false }),
}));

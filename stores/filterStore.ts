import { create } from 'zustand';
import type { IucnCode, Realm } from '@/lib/data/schema';

export interface FilterState {
  iucn: IucnCode[];
  realms: Realm[];
  families: string[];
  migratory: boolean | null;
  keyword: string;
}

interface FilterActions {
  toggleIucn: (code: IucnCode) => void;
  toggleRealm: (r: Realm) => void;
  toggleFamily: (f: string) => void;
  setMigratory: (v: boolean | null) => void;
  setKeyword: (k: string) => void;
  reset: () => void;
  setFilters: (f: Partial<FilterState>) => void;
}

const INITIAL: FilterState = {
  iucn: [],
  realms: [],
  families: [],
  migratory: null,
  keyword: '',
};

export const useFilterStore = create<FilterState & FilterActions>((set) => ({
  ...INITIAL,
  
  toggleIucn: (code) => set((s) => ({
    iucn: s.iucn.includes(code) ? s.iucn.filter((c) => c !== code) : [...s.iucn, code],
  })),
  
  toggleRealm: (r) => set((s) => ({
    realms: s.realms.includes(r) ? s.realms.filter((x) => x !== r) : [...s.realms, r],
  })),
  
  toggleFamily: (f) => set((s) => ({
    families: s.families.includes(f) ? s.families.filter((x) => x !== f) : [...s.families, f],
  })),
  
  setMigratory: (v) => set({ migratory: v }),
  setKeyword: (k) => set({ keyword: k }),
  reset: () => set(INITIAL),
  setFilters: (f) => set(f),
}));

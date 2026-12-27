import { create } from 'zustand';
import { favoritesDb, type FavoriteRow } from '@/lib/data/favoritesDb';

interface FavoritesState {
  /** 按加入时间从新到旧 */
  items: FavoriteRow[];
  loaded: boolean;
}

interface FavoritesActions {
  hydrate: () => Promise<void>;
  has: (id: string) => boolean;
  toggle: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  clear: () => Promise<void>;
}

const sortRows = (rows: FavoriteRow[]) => [...rows].sort((a, b) => b.addedAt - a.addedAt);

/** 观鸟清单：内存状态 + IndexedDB 持久化（不可用时只保留在内存） */
export const useFavoritesStore = create<FavoritesState & FavoritesActions>((set, get) => ({
  items: [],
  loaded: false,
  hydrate: async () => {
    if (get().loaded) return;
    const db = favoritesDb();
    let rows: FavoriteRow[] = [];
    try {
      rows = db ? await db.favorites.toArray() : [];
    } catch {
      rows = [];
    }
    // 读库期间若已有改动，以内存为准并合并
    const mem = get().items;
    const merged = new Map(rows.map((r) => [r.id, r]));
    for (const r of mem) merged.set(r.id, r);
    set({ items: sortRows([...merged.values()]), loaded: true });
  },
  has: (id) => get().items.some((r) => r.id === id),
  toggle: async (id) => {
    if (get().has(id)) return get().remove(id);
    const row = { id, addedAt: Date.now() };
    set({ items: sortRows([row, ...get().items]) });
    await favoritesDb()?.favorites.put(row).catch(() => undefined);
  },
  remove: async (id) => {
    set({ items: get().items.filter((r) => r.id !== id) });
    await favoritesDb()?.favorites.delete(id).catch(() => undefined);
  },
  clear: async () => {
    set({ items: [] });
    await favoritesDb()?.favorites.clear().catch(() => undefined);
  },
}));

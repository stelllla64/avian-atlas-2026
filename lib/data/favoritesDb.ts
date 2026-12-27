import Dexie, { type EntityTable } from 'dexie';

export interface FavoriteRow {
  id: string;
  addedAt: number;
}

type FavoritesDb = Dexie & { favorites: EntityTable<FavoriteRow, 'id'> };

let db: FavoritesDb | null = null;

/** 浏览器端 IndexedDB；服务端或不支持时返回 null */
export function favoritesDb(): FavoritesDb | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!db) {
    db = new Dexie('avian-atlas') as FavoritesDb;
    db.version(1).stores({ favorites: 'id, addedAt' });
  }
  return db;
}

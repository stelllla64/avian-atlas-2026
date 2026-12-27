import { beforeEach, describe, expect, it } from 'vitest';
import { useFavoritesStore } from '@/stores/favoritesStore';

describe('favoritesStore（无 IndexedDB 时仅内存）', () => {
  beforeEach(() => {
    useFavoritesStore.setState({ items: [], loaded: false });
  });

  it('hydrate 后标记已加载', async () => {
    await useFavoritesStore.getState().hydrate();
    expect(useFavoritesStore.getState().loaded).toBe(true);
    expect(useFavoritesStore.getState().items).toEqual([]);
  });

  it('toggle 加入与移出', async () => {
    const s = useFavoritesStore.getState();
    await s.toggle('grus-japonensis');
    expect(useFavoritesStore.getState().has('grus-japonensis')).toBe(true);
    await useFavoritesStore.getState().toggle('grus-japonensis');
    expect(useFavoritesStore.getState().has('grus-japonensis')).toBe(false);
  });

  it('新加入的排在前面，clear 清空', async () => {
    useFavoritesStore.setState({ items: [{ id: 'a', addedAt: 1 }] });
    await useFavoritesStore.getState().toggle('b');
    expect(useFavoritesStore.getState().items.map((r) => r.id)).toEqual(['b', 'a']);
    await useFavoritesStore.getState().clear();
    expect(useFavoritesStore.getState().items).toEqual([]);
  });

  it('读库前的改动在 hydrate 后保留', async () => {
    await useFavoritesStore.getState().toggle('x');
    await useFavoritesStore.getState().hydrate();
    expect(useFavoritesStore.getState().has('x')).toBe(true);
  });
});

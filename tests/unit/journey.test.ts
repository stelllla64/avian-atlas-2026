import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { IndexEntry } from '@/lib/data/schema';
import { exampleQuery, mapPath, parseFocus, recordComparison } from '@/lib/data/journey';
import { focusBird, snapshot, undoMap, useJourney } from '@/stores/journeyStore';
import { useMapStore } from '@/stores/mapStore';
import { useFilterStore } from '@/stores/filterStore';

const index: IndexEntry[] = JSON.parse(readFileSync('public/data/index.json', 'utf8')).species;
const lark = index.find((s) => s.id === 'alauda-arvensis')!;
const kingfisher = index.find((s) => s.id === 'alcedo-atthis')!;

describe('原作动线：分享和本地月份对比', () => {
  it('分享链接只保留鸟种、有效月份和地图模式', () => {
    const link = mapPath('zh', lark.id, 4, '3d');
    expect(link).toBe('/zh/atlas?bird=alauda-arvensis&month=4&view=3d');
    expect(parseFocus(link.split('?')[1], index)).toMatchObject({ bird: lark, month: 4, view: '3d' });
    expect(mapPath('en', lark.id, 0)).toBe('/en/atlas?bird=alauda-arvensis');
  });
  it('无效参数不能成为图鉴外物种或错误月份', () => {
    expect(parseFocus('?bird=missing&month=7&view=phone&group=not-a-code', index)).toEqual({
      bird: undefined,
      month: 0,
      view: '2d',
      group: undefined,
    });
    for (const m of ['NaN', '0', '-1', '2.5', '13'])
      expect(parseFocus('?bird=' + lark.id + '&month=' + m, index).month).toBe(0);
    expect(parseFocus('?group=VU', index).group).toBe('VU');
  });
  it.each(['zh', 'en'] as const)('两种语言的预填问题都可以直接查本地数据：%s', (locale) => {
    for (const m of [1, 4, 8, 12]) {
      expect(recordComparison(exampleQuery(lark, locale, m), index, locale)).toEqual({
        entry: lark,
        months: [m, m === 8 ? 4 : 8],
      });
    }
    expect(recordComparison(exampleQuery(kingfisher, locale, 0), index, locale)).toBeNull();
  });
  it('兼容汉字月份，但不捏造无效问题的结果', () => {
    expect(recordComparison('云雀在十一月和十二月的观测记录有什么区别？', index, 'zh')?.months).toEqual([11, 12]);
    for (const q of [
      '云雀在8月和8月的观测记录有什么不同？',
      '云雀在4月和13月的观测记录有什么不同？',
      '云雀在哪里？',
      '飞行器在4月和8月的观测记录有多少？',
    ])
      expect(recordComparison(q, index, 'zh')).toBeNull();
  });
});

describe('原作动线：筛选和撤销', () => {
  beforeEach(() => {
    useFilterStore.getState().reset();
    useMapStore.setState(useMapStore.getInitialState());
    useJourney.setState(useJourney.getInitialState());
  });
  it('保留兼容筛选，暂存冲突筛选', () => {
    useFilterStore.getState().setKeyword('云雀');
    focusBird(lark, 4);
    expect(useFilterStore.getState().keyword).toBe('云雀');
    focusBird(kingfisher);
    expect(useFilterStore.getState().keyword).toBe('');
    expect(useJourney.getState().restoreFilters?.keyword).toBe('云雀');
  });
  it('撤销恢复物种、月份、镜头与筛选，不重新播放', () => {
    focusBird(lark, 4, '3d');
    useFilterStore.getState().setKeyword('云雀');
    useMapStore.getState().startMigration(lark.id);
    const before = snapshot();
    focusBird(kingfisher, 0, '2d');
    useJourney.setState({ undo: { before, id: 'answer' } });
    undoMap();
    expect(snapshot()).toEqual(before);
    expect(useMapStore.getState().isPlaying).toBe(false);
    expect(useJourney.getState().undo).toBeNull();
  });
});

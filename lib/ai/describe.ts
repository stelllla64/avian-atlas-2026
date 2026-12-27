import type { IndexEntry, Locale } from '@/lib/data/schema';
import { DIET_LABELS, HABITAT_LABELS, IUCN_LABELS, REALM_LABELS } from '@/lib/data/labels';
import type { Criteria } from '@/lib/data/search';
import { birdNameText } from '@/lib/i18n/birdName';
import type { StepName } from './events';

/** 过程显示用的文字：把一次工具调用说成人能看懂的一句话，例如“移动地图 · 亚洲” */

const REGIONS = {
  antarctica: { zh: '南极洲', en: 'Antarctica' },
  oceania: { zh: '大洋洲', en: 'Oceania' },
  asia: { zh: '亚洲', en: 'Asia' },
  europe: { zh: '欧洲', en: 'Europe' },
  africa: { zh: '非洲', en: 'Africa' },
  northAmerica: { zh: '北美洲', en: 'North America' },
  southAmerica: { zh: '南美洲', en: 'South America' },
  ocean: { zh: '海洋', en: 'the ocean' },
} as const;

/** 按经纬度粗略判断所在大洲，只用于过程显示 */
export function regionName(lat: number, lng: number, locale: Locale): string {
  const pick = (k: keyof typeof REGIONS) => REGIONS[k][locale];
  if (lat < -60) return pick('antarctica');
  if (lat < -10 && lat >= -50 && lng >= 110) return pick('oceania');
  if (lat <= 0 && lat >= -12 && lng >= 141) return pick('oceania');
  if (lng >= 35 && lng < 60 && lat >= 12 && lat < 42) return pick('asia');
  if (lng >= 60 && lat >= -11 && lat <= 82) return pick('asia');
  if (lng >= -25 && lng < 60 && lat >= 36 && lat <= 72) return pick('europe');
  if (lng >= -20 && lng < 52 && lat >= -36 && lat < 38) return pick('africa');
  if (lng >= -170 && lng < -50 && lat >= 12) return pick('northAmerica');
  if (lng >= -92 && lng < -30 && lat >= -57 && lat < 12) return pick('southAmerica');
  if (lng < -120 && lat > -30 && lat < 30) return pick('oceania');
  return pick('ocean');
}

export function coordText(lat: number, lng: number): string {
  return `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(1)}°${lng >= 0 ? 'E' : 'W'}`;
}

export function criteriaLabel(c: Criteria & { keyword?: string }, locale: Locale): string {
  const sep = locale === 'zh' ? '、' : ', ';
  const parts: string[] = [];
  if (c.keyword) parts.push(c.keyword);
  if (c.realms?.length) parts.push(c.realms.map((r) => REALM_LABELS[r][locale]).join(sep));
  if (c.iucn?.length) parts.push(c.iucn.map((i) => IUCN_LABELS[i][locale]).join(sep));
  if (c.habitat?.length) parts.push(c.habitat.map((h) => HABITAT_LABELS[h][locale]).join(sep));
  if (c.diet?.length) parts.push(c.diet.map((d) => DIET_LABELS[d][locale]).join(sep));
  if (c.families?.length) parts.push(c.families.join(sep));
  if (c.migratory !== undefined && c.migratory !== null) {
    parts.push(locale === 'zh' ? (c.migratory ? '候鸟' : '留鸟') : c.migratory ? 'migratory' : 'resident');
  }
  if (c.sort) parts.push(locale === 'zh' ? (c.sort === 'size-desc' ? '按体型从大到小' : '按体型从小到大') : c.sort === 'size-desc' ? 'largest first' : 'smallest first');
  return parts.join(' · ');
}

type Args = Record<string, unknown>;

/** 一次工具调用的补充说明 */
export function stepDetail(name: StepName, args: Args, byId: Map<string, IndexEntry>, locale: Locale): string {
  const bird = (id: unknown) => {
    const e = typeof id === 'string' ? byId.get(id) : undefined;
    return e ? birdNameText(e.names, locale) : typeof id === 'string' ? id : '';
  };
  switch (name) {
    case 'searchSpecies':
    case 'setFilter':
      return criteriaLabel(args as Criteria, locale);
    case 'searchKnowledge':
      return typeof args.query === 'string' ? args.query.slice(0, 60) : '';
    case 'getSpecies':
    case 'highlightSpecies':
    case 'playMigration':
    case 'openSpecies':
      return bird(args.id);
    case 'flyTo':
      return typeof args.lat === 'number' && typeof args.lng === 'number'
        ? `${regionName(args.lat, args.lng, locale)}（${coordText(args.lat, args.lng)}）`
        : '';
    case 'switchView':
      return args.view === '3d' ? (locale === 'zh' ? '3D 地球' : '3D globe') : locale === 'zh' ? '2D 地图' : '2D map';
    case 'compareSpecies':
      return Array.isArray(args.ids) ? args.ids.map(bird).join(locale === 'zh' ? '、' : ', ') : '';
    default:
      return '';
  }
}

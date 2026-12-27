import type { Locale, MigrationRoute, Species } from './schema';

/** 主路线用靛蓝实线；其余路线依次用青、赭、梅紫 */
export const ROUTE_COLORS = ['#34507a', '#2f6f6b', '#b98a2f', '#8a4f7d', '#5d7240'];

export interface StyledRoute {
  route: MigrationRoute;
  color: string;
  primary: boolean;
  label: string;
}

/** 主路线排在最前，并为每条路线分配颜色和名称 */
export function styledRoutes(sp: Pick<Species, 'migration'> | null | undefined, locale: Locale): StyledRoute[] {
  const rs = sp?.migration?.routes ?? [];
  const sorted = [...rs].sort((a, b) => Number(b.primary) - Number(a.primary));
  return sorted.map((route, i) => ({
    route,
    color: ROUTE_COLORS[i % ROUTE_COLORS.length],
    primary: i === 0,
    label: route.flyway[locale],
  }));
}

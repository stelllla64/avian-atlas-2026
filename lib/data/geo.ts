
import { cellToBoundary, cellToLatLng } from 'h3-js';
import type { Species } from './schema';

/** 把 monthly 中某月的原始计数归一化到 0-1（按当月最大值） */
export function monthlyCells(species: Species | null | undefined, month: number): [string, number][] | null {
  const list = species?.monthly?.[String(month)];
  if (!list || list.length === 0) return null;
  let max = 0;
  for (const [, v] of list) if (v > max) max = v;
  if (max <= 0) return null;
  // 计数跨度很大，用对数压缩，避免只有热点可见
  const lm = Math.log1p(max);
  return list.map(([c, v]) => [c, Math.log1p(v) / lm] as [string, number]);
}

/** 六边形顶点，[lng, lat] 顺序 */
export function cellRing(cell: string): [number, number][] {
  return cellToBoundary(cell).map(([lat, lng]) => [lng, lat] as [number, number]);
}

/** 六边形顶点，[lat, lng] 顺序 */
export function cellToBoundaryLatLng(cell: string): [number, number][] {
  return cellToBoundary(cell) as [number, number][];
}

/** 六边形中心 [lat, lng] */
export function cellCenter(cell: string): [number, number] {
  return cellToLatLng(cell);
}

/**
 * 把格子投影成一个柔和圆斑：中心点与覆盖半径。
 * 跨越日界线（投影后横向跨度过大）的格子返回 null。
 */
export function cellBlob(
  cell: string,
  project: (lngLat: [number, number]) => [number, number] | null,
  maxSpan: number,
): { x: number; y: number; r: number } | null {
  const [lat, lng] = cellToLatLng(cell);
  const c = project([lng, lat]);
  if (!c) return null;
  let r = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const [vlat, vlng] of cellToBoundary(cell)) {
    const p = project([vlng, vlat]);
    if (!p) return null;
    minX = Math.min(minX, p[0]);
    maxX = Math.max(maxX, p[0]);
    r = Math.max(r, Math.hypot(p[0] - c[0], p[1] - c[1]));
  }
  if (maxX - minX > maxSpan) return null;
  return { x: c[0], y: c[1], r };
}

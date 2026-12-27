
'use client';
import { useEffect, useMemo, useRef } from 'react';
import { geoNaturalEarth1, geoPath, geoGraticule10 } from 'd3-geo';
import { feature } from 'topojson-client';
import { useQuery } from '@tanstack/react-query';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { IndexEntry, Locale, Species } from '@/lib/data/schema';
import { IUCN_PIN } from '@/lib/data/labels';
import { useMapStore } from '@/stores/mapStore';
import { messagesFor } from '@/lib/i18n/messages';
import { birdNameText } from '@/lib/i18n/birdName';
import { cellBlob, monthlyCells } from '@/lib/data/geo';
import { styledRoutes } from '@/lib/data/routes';

const W = 960;
const H = 500;
const MAX_K = 16;

interface FlatMapProps {
  species: IndexEntry[];
  detail: Species | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  locale: Locale;
}

const projection = geoNaturalEarth1().fitExtent([[4, 4], [W - 4, H - 4]], { type: 'Sphere' });
const pathGen = geoPath(projection);

function kFromZoom(zoom: number) {
  return Math.min(MAX_K, Math.max(1, 2 ** (zoom - 2)));
}

/** 根据地图中心与缩放计算平移，并限制在地图范围内 */
function transformFor(lat: number, lng: number, zoom: number) {
  const k = kFromZoom(zoom);
  const p = projection([lng, lat]) ?? [W / 2, H / 2];
  const tx = Math.min(0, Math.max(W - k * W, W / 2 - k * p[0]));
  const ty = Math.min(0, Math.max(H - k * H, H / 2 - k * p[1]));
  return { k, tx, ty };
}

const project = (p: [number, number]) => projection(p) as [number, number] | null;
type Blob = { x: number; y: number; r: number; v: number };

/** 把格子列表转成柔和圆斑；跨越日界线的格子跳过 */
function toBlobs(list: [string, number][]): Blob[] {
  const out: Blob[] = [];
  for (const [cell, v] of list) {
    const b = cellBlob(cell, project, W / 3);
    if (b) out.push({ ...b, v });
  }
  return out;
}

function useLand() {
  return useQuery({
    queryKey: ['land-110m'],
    staleTime: Infinity,
    queryFn: async () => {
      const res = await fetch('/data/land-110m.json');
      const topo = (await res.json()) as Topology<{ land: GeometryCollection }>;
      return pathGen(feature(topo, topo.objects.land)) ?? '';
    },
  });
}

export function FlatMap({ species, detail, selectedId, onSelect, locale }: FlatMapProps) {
  const t = messagesFor(locale);
  const latitude = useMapStore((s) => s.latitude);
  const longitude = useMapStore((s) => s.longitude);
  const zoom = useMapStore((s) => s.zoom);
  const month = useMapStore((s) => s.currentMonth);
  const setFocus = useMapStore((s) => s.setFocus);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; lat: number; lng: number; moved: boolean } | null>(null);
  const land = useLand();

  const { k, tx, ty } = transformFor(latitude, longitude, zoom);

  const graticule = useMemo(() => pathGen(geoGraticule10()) ?? '', []);
  const sphere = useMemo(() => pathGen({ type: 'Sphere' }) ?? '', []);

  const activeDetail = detail && detail.id === selectedId ? detail : null;

  const distribution = useMemo(() => {
    if (!activeDetail) return [];
    return toBlobs(activeDetail.distribution);
  }, [activeDetail]);

  const monthly = useMemo(() => {
    const cells = monthlyCells(activeDetail, month);
    if (!cells) return null;
    return toBlobs(cells);
  }, [activeDetail, month]);

  const routes = useMemo(
    () =>
      styledRoutes(activeDetail, locale).map((s) => {
        const pts = s.route.route.map((w) => ({ p: projection([w.lng, w.lat]) ?? [0, 0], month: w.month }));
        return { ...s, d: 'M' + pts.map(({ p }) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L'), pts };
      }),
    [activeDetail, locale],
  );
  const route = routes[0] ?? null;

  const hasMonthly = Boolean(activeDetail?.monthly);

  /** 把屏幕像素换算成 viewBox 单位 */
  const scaleFactor = () => {
    const el = svgRef.current;
    if (!el) return 1;
    return W / el.getBoundingClientRect().width;
  };

  const zoomBy = (delta: number) => setFocus(latitude, longitude, Math.min(6, Math.max(2, zoom + delta)));

  // 滚轮缩放需要非被动监听才能阻止页面滚动
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const s = useMapStore.getState();
      s.setFocus(s.latitude, s.longitude, Math.min(6, Math.max(2, s.zoom + (e.deltaY < 0 ? 0.5 : -0.5))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (k <= 1) return;
    drag.current = { x: e.clientX, y: e.clientY, lat: latitude, lng: longitude, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved) {
      d.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const f = scaleFactor();
    const start = transformFor(d.lat, d.lng, zoom);
    const ntx = Math.min(0, Math.max(W - k * W, start.tx + dx * f));
    const nty = Math.min(0, Math.max(H - k * H, start.ty + dy * f));
    const ll = projection.invert?.([(W / 2 - ntx) / k, (H / 2 - nty) / k]);
    if (ll) setFocus(ll[1], ll[0], zoom);
  };
  const endDrag = () => {
    // 延后清除，让 click 事件能识别刚结束的拖动
    setTimeout(() => {
      drag.current = null;
    }, 0);
  };
  const wasDrag = () => Boolean(drag.current?.moved);

  const dotR = 4.5 / Math.sqrt(k);

  return (
    <div className="atlas-flat relative w-full paper-card rounded-[var(--radius-card)] overflow-hidden bg-paper-light">
      <svg
        ref={svgRef}
        viewBox={'0 0 ' + W + ' ' + H}
        role="img"
        aria-label={t.atlas.mapLabel}
        className={'block w-full h-auto select-none touch-none ' + (k > 1 ? 'cursor-grab active:cursor-grabbing' : '')}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerLeave={endDrag}
        onClick={() => {
          if (!wasDrag() && selectedId) onSelect(null);
        }}
      >
        <defs>
          <radialGradient id="sea" cx="50%" cy="45%" r="70%">
            <stop offset="0%" stopColor="#a9c8de" />
            <stop offset="100%" stopColor="#7ea6c4" />
          </radialGradient>
          <radialGradient id="blob-teal">
            <stop offset="0%" stopColor="var(--color-teal)" stopOpacity={0.9} />
            <stop offset="55%" stopColor="var(--color-teal)" stopOpacity={0.42} />
            <stop offset="100%" stopColor="var(--color-teal)" stopOpacity={0} />
          </radialGradient>
          <radialGradient id="blob-month">
            <stop offset="0%" stopColor="#1f5f55" stopOpacity={0.92} />
            <stop offset="45%" stopColor="#3f8a72" stopOpacity={0.5} />
            <stop offset="100%" stopColor="#8fc39a" stopOpacity={0} />
          </radialGradient>
          <filter id="blob-soft" x="-5%" y="-5%" width="110%" height="110%">
            <feGaussianBlur stdDeviation={2} />
          </filter>
        </defs>
        <g transform={'translate(' + tx.toFixed(2) + ',' + ty.toFixed(2) + ') scale(' + k + ')'}>
          <path d={sphere} fill="url(#sea)" stroke="var(--color-ink-faint)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <path d={graticule} fill="none" stroke="var(--color-line)" strokeWidth={0.5} vectorEffect="non-scaling-stroke" />
          {/* 地表覆盖底图：森林、草原、荒漠、冰雪，与本投影逐像素对齐 */}
          <image href="/maps/landcover-ne1.webp" x={0} y={0} width={W} height={H} preserveAspectRatio="none" opacity={0.92} />
          {land.data && (
            <path d={land.data} fill="none" stroke="#f6f1e4" strokeOpacity={0.75} strokeWidth={0.7} vectorEffect="non-scaling-stroke" />
          )}

          {activeDetail && (
            <g aria-hidden="true">
              <g filter="url(#blob-soft)" style={{ mixBlendMode: 'multiply' }}>
                {distribution.map((c, i) => (
                  <circle key={i} cx={c.x.toFixed(1)} cy={c.y.toFixed(1)} r={(c.r * 1.7).toFixed(1)} fill="url(#blob-teal)" fillOpacity={monthly ? 0.15 + c.v * 0.2 : 0.3 + c.v * 0.6} />
                ))}
              </g>
              {monthly && (
                <g filter="url(#blob-soft)" style={{ mixBlendMode: 'multiply' }}>
                  {monthly.map((c, i) => (
                    <circle className="month-density" key={'m' + month+'-'+i} cx={c.x.toFixed(1)} cy={c.y.toFixed(1)} r={(c.r * 1.7).toFixed(1)} fill="url(#blob-month)" fillOpacity={0.3 + c.v * 0.6} />
                  ))}
                </g>
              )}
            </g>
          )}

          {routes.length > 0 && (
            <g>
              {[...routes].reverse().map((r) => (
                <g key={r.route.id}>
                  <path d={r.d} fill="none" stroke="var(--color-paper-light)" strokeOpacity={r.primary ? 1 : 0.7} strokeWidth={r.primary ? 5 : 4} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                  <path
                    d={r.d}
                    fill="none"
                    stroke={r.color}
                    strokeOpacity={r.primary ? 1 : 0.85}
                    strokeWidth={r.primary ? 2.6 : 1.8}
                    strokeDasharray={r.route.inferred?'6 5':r.primary ? undefined : '5 4'}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={r.primary ? 'route-flow' : undefined}
                    vectorEffect="non-scaling-stroke"
                  >
                    <title>{r.label}</title>
                  </path>
                  {r.pts.map(({ p, month: m }, i) => {
                    const now = m === month;
                    if (!r.primary && !now) return <circle key={i} cx={p[0]} cy={p[1]} r={2.4 / k} fill={r.color} />;
                    return (
                      <g key={i} transform={'translate(' + p[0] + ',' + p[1] + ') scale(' + 1 / k + ')'}>
                        <circle r={now ? (r.primary ? 7 : 5) : 4} fill={now ? 'var(--color-vermilion)' : r.color} stroke="var(--color-paper-light)" strokeWidth={1.5} />
                        {now && r.primary && (
                          <text y={-11} textAnchor="middle" className="hand" fontSize={14} fill="var(--color-ink)" stroke="var(--color-paper-light)" strokeWidth={3} paintOrder="stroke">
                            {t.common.monthsShort[m - 1]}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              ))}
            </g>
          )}

          <g>
            {species.map((s) => {
              const p = projection([s.centroid[1], s.centroid[0]]);
              if (!p) return null;
              const sel = s.id === selectedId;
              if (selectedId && !sel) return null;
              return (
                <circle
                  key={s.id}
                  cx={p[0]}
                  cy={p[1]}
                  r={sel ? dotR * 1.6 : dotR}
                  fill={IUCN_PIN[s.iucn]}
                  stroke={sel ? 'var(--color-ink)' : 'var(--color-paper-light)'}
                  strokeWidth={sel ? 2 : 1}
                  vectorEffect="non-scaling-stroke"
                  className="cursor-pointer transition-[r] hover:opacity-80"
                  role="button"
                  tabIndex={0}
                  aria-label={birdNameText(s.names, locale)}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!wasDrag()) onSelect(sel ? null : s.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelect(sel ? null : s.id);
                    }
                  }}
                >
                  <title>{birdNameText(s.names, locale)}</title>
                </circle>
              );
            })}
          </g>
        </g>
      </svg>

      <div className="absolute top-3 right-3 flex flex-col gap-1.5">
        <MapButton label={t.atlas.zoomIn} onClick={() => zoomBy(1)}>+</MapButton>
        <MapButton label={t.atlas.zoomOut} onClick={() => zoomBy(-1)}>−</MapButton>
        <MapButton label={t.atlas.resetView} onClick={() => setFocus(20, 100, 2)}>⟲</MapButton>
      </div>

      <div className="map-legend absolute left-3 bottom-3 paper-card rounded-lg px-3 py-2 text-xs text-ink-soft max-w-[70%]">
        {activeDetail ? (
          <>
            <div className="flex items-center gap-2">
              <span>{t.atlas.density}</span>
              <span>{t.atlas.low}</span>
              <span
                aria-hidden="true"
                className="inline-block w-20 h-2.5 rounded-full"
                style={{
                  background: monthly
                    ? 'linear-gradient(to right, rgba(143,195,154,0), rgba(63,138,114,.35) 35%, rgba(31,95,85,.9))'
                    : 'linear-gradient(to right, rgba(47,111,107,0), rgba(47,111,107,.25) 30%, rgba(47,111,107,.85))',
                }}
              />
              <span>{t.atlas.high}</span>
            </div>
            <div className="mt-1">
              {!month?(locale==='zh'?'全年观测分布':'Annual observations'):monthly
                ? t.atlas.monthly.replace('{month}', t.common.months[month - 1])
                : hasMonthly
                  ? t.atlas.monthly.replace('{month}', t.common.months[month - 1]) + ' · 0'
                  : t.atlas.noMonthly}
            </div>
            {route && (
              <div className="mt-1.5 space-y-0.5">
                <div className="text-ink">{routes.length > 1 ? t.atlas.routesN.replace('{n}', String(routes.length)) : t.atlas.route}</div>
                {routes.map((r) => (
                  <div key={r.route.id} className="flex items-center gap-2">
                    <svg aria-hidden="true" width="24" height="6" className="shrink-0">
                      <line x1="1" y1="3" x2="23" y2="3" stroke={r.color} strokeWidth={r.primary ? 2.6 : 1.8} strokeDasharray={r.route.inferred?'5 4':r.primary ? undefined : '4 3'} strokeLinecap="round" />
                    </svg>
                    <span>
                      {r.label}
                      {r.route.inferred && <span className="text-ink-faint"> · {t.atlas.inferredRoute}</span>}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <span>{t.atlas.hint}</span>
        )}
      </div>
    </div>
  );
}

function MapButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="w-9 h-9 grid place-items-center paper-card rounded-lg text-lg leading-none text-ink hover:bg-paper-deep focus-ring"
    >
      {children}
    </button>
  );
}

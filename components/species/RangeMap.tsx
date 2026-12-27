'use client';
import { useMemo } from 'react';
import { geoNaturalEarth1, geoPath, geoGraticule10 } from 'd3-geo';
import { feature } from 'topojson-client';
import { useQuery } from '@tanstack/react-query';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { Locale, Species } from '@/lib/data/schema';
import { messagesFor } from '@/lib/i18n/messages';
import { birdNameText } from '@/lib/i18n/birdName';
import { cellBlob } from '@/lib/data/geo';
import { styledRoutes } from '@/lib/data/routes';

const W = 960;
const H = 500;
const projection = geoNaturalEarth1().fitExtent([[4, 4], [W - 4, H - 4]], { type: 'Sphere' });
const pathGen = geoPath(projection);

const project = (p: [number, number]) => projection(p) as [number, number] | null;

/** 详情页的静态分布图：柔和渐变的分布云 + 可选迁徙航线 */
export function RangeMap({ species, locale }: { species: Species; locale: Locale }) {
  const t = messagesFor(locale);
  const land = useQuery({
    queryKey: ['land-110m'],
    staleTime: Infinity,
    queryFn: async () => {
      const res = await fetch('/data/land-110m.json');
      const topo = (await res.json()) as Topology<{ land: GeometryCollection }>;
      return pathGen(feature(topo, topo.objects.land)) ?? '';
    },
  });
  const sphere = useMemo(() => pathGen({ type: 'Sphere' }) ?? '', []);
  const graticule = useMemo(() => pathGen(geoGraticule10()) ?? '', []);
  const blobs = useMemo(() => {
    const out: { x: number; y: number; r: number; v: number }[] = [];
    for (const [cell, v] of species.distribution) {
      const b = cellBlob(cell, project, W / 3);
      if (b) out.push({ ...b, v });
    }
    return out;
  }, [species]);
  const uid = 'rm-' + species.id;
  const routes = useMemo(
    () =>
      styledRoutes(species, locale).map((sr) => ({
        ...sr,
        pts: sr.route.route
          .map((p) => ({ p: projection([p.lng, p.lat]), month: p.month }))
          .filter((x): x is { p: [number, number]; month: number } => Boolean(x.p)),
      })),
    [species, locale],
  );

  return (
    <figure className="paper-card rounded-[var(--radius-card)] overflow-hidden">
      <svg
        viewBox={'0 0 ' + W + ' ' + H}
        className="w-full h-auto block bg-paper-light"
        role="img"
        aria-label={t.species.distribution + ' · ' + birdNameText(species.names, locale)}
      >
        <defs>
          <radialGradient id={uid + '-sea'} cx="50%" cy="45%" r="70%">
            <stop offset="0%" stopColor="#a9c8de" />
            <stop offset="100%" stopColor="#7ea6c4" />
          </radialGradient>
          <radialGradient id={uid + '-blob'}>
            <stop offset="0%" stopColor="#1f5f55" stopOpacity={0.92} />
            <stop offset="45%" stopColor="#3f8a72" stopOpacity={0.5} />
            <stop offset="100%" stopColor="#8fc39a" stopOpacity={0} />
          </radialGradient>
          <filter id={uid + '-soft'} x="-5%" y="-5%" width="110%" height="110%">
            <feGaussianBlur stdDeviation={2.2} />
          </filter>
        </defs>
        <path d={sphere} fill={'url(#' + uid + '-sea)'} />
        <path d={graticule} fill="none" stroke="var(--color-line)" strokeWidth={0.5} opacity={0.6} />
        <image href="/maps/landcover-ne1.webp" x={0} y={0} width={W} height={H} preserveAspectRatio="none" opacity={0.92} />
        {land.data && <path d={land.data} fill="none" stroke="rgba(40,50,45,.35)" strokeWidth={0.5} />}
        <g filter={'url(#' + uid + '-soft)'} style={{ mixBlendMode: 'multiply' }}>
          {blobs.map((b, i) => (
            <circle key={i} cx={b.x.toFixed(1)} cy={b.y.toFixed(1)} r={(b.r * 1.7).toFixed(1)} fill={'url(#' + uid + '-blob)'} fillOpacity={0.3 + b.v * 0.6} />
          ))}
        </g>
        {[...routes].reverse().map((r) =>
          r.pts.length > 1 ? (
            <g key={r.route.id}>
              <polyline
                points={r.pts.map((x) => x.p.join(',')).join(' ')}
                fill="none"
                stroke="rgba(251,248,241,.85)"
                strokeWidth={r.primary ? 5 : 3.5}
                strokeLinejoin="round"
              />
              <polyline
                points={r.pts.map((x) => x.p.join(',')).join(' ')}
                fill="none"
                stroke={r.color}
                strokeWidth={r.primary ? 2.6 : 1.8}
                strokeDasharray={r.primary ? '8 6' : '5 4'}
                className={r.primary ? 'route-flow' : undefined}
                strokeLinejoin="round"
                opacity={r.primary ? 1 : 0.85}
              />
              {r.primary
                ? r.pts.map((x, i) => (
                    <g key={i} transform={'translate(' + x.p[0] + ',' + x.p[1] + ')'}>
                      <circle r={5} fill="var(--color-paper-light)" stroke={r.color} strokeWidth={2} />
                      <text y={-9} textAnchor="middle" fontSize={12} fill="var(--color-ink)" stroke="var(--color-paper-light)" strokeWidth={3} paintOrder="stroke">
                        {t.common.monthsShort[x.month - 1]}
                      </text>
                    </g>
                  ))
                : r.pts.map((x, i) => <circle key={i} cx={x.p[0]} cy={x.p[1]} r={2.4} fill={r.color} stroke="var(--color-paper-light)" strokeWidth={1} />)}
            </g>
          ) : null,
        )}
        <path d={sphere} fill="none" stroke="var(--color-ink-soft)" strokeWidth={1} />
      </svg>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-xs text-ink-soft border-t border-line">
        <span>{t.species.distributionDesc}</span>
        <span className="inline-flex items-center gap-1.5 ml-auto">
          {t.atlas.low}
          <span className="h-2 w-16 rounded-full" style={{ background: 'linear-gradient(90deg, rgba(143,195,154,0), rgba(63,138,114,.35) 35%, rgba(31,95,85,.9))', filter: 'blur(0.4px)' }} />
          {t.atlas.high}
        </span>
        {routes.length > 1 && <span>{t.species.routesN.replace('{n}', String(routes.length))}</span>}
        {routes.map((r) => (
          <span key={r.route.id} className="inline-flex items-center gap-1.5">
            <span className="w-5 border-t-2 border-dashed" style={{ borderColor: r.color }} />
            {r.label}
            {r.route.inferred && <span className="text-ink-faint">（{t.species.inferredRoute}）</span>}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

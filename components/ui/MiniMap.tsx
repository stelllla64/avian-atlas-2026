'use client';
import { useId } from 'react';
import { MINI_COLS, MINI_ROWS } from '@/lib/data/schema';

interface MiniMapProps {
  hex: string;
  className?: string;
}

/** 36×18 栅格迷你分布图：世界陆地为底，分布区晕染在陆地范围内（海洋保持留白） */
export function MiniMap({ hex, className = '' }: MiniMapProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const fid = 'mm' + uid;
  const mid = 'mk' + uid;
  const bits: boolean[] = [];
  for (let i = 0; i < hex.length; i++) {
    const n = parseInt(hex[i], 16);
    bits.push((n & 8) !== 0, (n & 4) !== 0, (n & 2) !== 0, (n & 1) !== 0);
  }

  return (
    <svg
      viewBox={`0 0 ${MINI_COLS} ${MINI_ROWS}`}
      className={`${className} rounded-sm`}
      preserveAspectRatio="none"
      aria-hidden="true"
      style={{ background: '#edf2f1' }}
    >
      <defs>
        <filter id={fid} x="-10%" y="-20%" width="120%" height="140%">
          <feGaussianBlur stdDeviation={0.5} />
        </filter>
        <mask id={mid} maskUnits="userSpaceOnUse" x={0} y={0} width={MINI_COLS} height={MINI_ROWS}>
          <image href="/maps/land-mini-mask.svg" x={0} y={0} width={MINI_COLS} height={MINI_ROWS} preserveAspectRatio="none" />
        </mask>
      </defs>
      <image href="/maps/land-mini.svg" x={0} y={0} width={MINI_COLS} height={MINI_ROWS} preserveAspectRatio="none" />
      <g mask={`url(#${mid})`}>
        <g filter={`url(#${fid})`} style={{ mixBlendMode: 'multiply' }}>
          {bits.map((on, i) => {
            if (!on) return null;
            const x = i % MINI_COLS;
            const y = Math.floor(i / MINI_COLS);
            return <circle key={i} cx={x + 0.5} cy={y + 0.5} r={0.75} fill="var(--color-teal)" opacity={0.6} />;
          })}
        </g>
      </g>
    </svg>
  );
}

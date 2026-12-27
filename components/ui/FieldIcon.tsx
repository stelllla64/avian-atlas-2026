/** 小尺寸线描图标，沿用纸本图鉴配色，不使用在线图标服务。 */
const strokes = {
  arrow: 'M3 12h17m-6-6 6 6-6 6',
  back: 'M21 12H4m6-6-6 6 6 6',
  play: 'M7 4.5 19 12 7 19.5Z',
  pause: 'M8 5v14m8-14v14',
  close: 'M5 5l14 14M19 5 5 19',
  sound: 'M2 11v2m4-6v10m4-14v18m4-15v12m4-9v6m4-4v2',
  map: 'M2 5l7-2 6 2 7-2v16l-7 2-6-2-7 2ZM9 3v16m6-14v16',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2Q3 12 12 22 21 12 12 2Z',
  book: 'M2 5q4-3 10 0 6-3 10 0v15q-5-3-10 0-5-3-10 0ZM12 5v15',
  bookmark: 'M6 3h12v18l-6-4-6 4Z',
  chat: 'M10 19H6l-4 3 1.4-6A9.3 9.3 0 0 1 3 8C6 1 19 1 21 9c2 6-3 10-11 10ZM8 10h8m-8 4h5',
  down: 'M6 9l6 6 6-6',
  menu: 'M3 6h18M3 12h18M3 18h18',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  filter: 'M2 7h5m5 0h10M2 17h10m5 0h5M7 5h5v4H7zm5 10h5v4h-5z',
  home: 'M2 11 12 3l10 8M5 10v11h5v-7h4v7h5V10',
  repeat: 'M4 4v6h6M4 10a8 8 0 1 1 1 7',
  feather: 'M3 22 16 8M6 18q-2-7 5-13Q15 1 22 2q-1 9-5 13l-6 1 3 1q-3 2-8 1Z',
};
export function FieldIcon({ name, size = 18 }: { name: keyof typeof strokes; size?: number }) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === 'play' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={name === 'pause' ? 3 : 1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="field-icon"
    >
      <path d={strokes[name]} />
    </svg>
  );
}

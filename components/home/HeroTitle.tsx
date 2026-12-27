'use client';

/** 主页艺术字标题：墨色毛笔字 + 飘落的羽毛 + 从「迹」末笔飞出的迁徙航线 + 朱红印章 */
export function HeroTitle({ title, still }: { title: string; still: boolean }) {
  return (
    <div className="hero-art relative inline-block">
      {/* 毛笔边缘：轻微扰动字形轮廓，模拟墨在宣纸上的洇开 */}
      <svg width="0" height="0" className="absolute" aria-hidden="true" focusable="false">
        <filter id="hero-ink" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="5" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>

      <h1 id="hero-title" className={'hero-title hand font-bold leading-none' + (still ? '' : ' hero-ink-reveal')}>
        {title}
      </h1>

      {/* 羽毛：贴着「羽」字左上角缓缓飘动 */}
      <svg
        viewBox="0 0 40 100"
        aria-hidden="true"
        className={'absolute pointer-events-none' + (still ? '' : ' hero-feather')}
        style={{ left: '-0.2em', top: '-0.16em', width: '0.2em', rotate: '-38deg' }}
      >
        <defs>
          <linearGradient id="feather-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7fa7b0" stopOpacity="0.15" />
            <stop offset="55%" stopColor="#4d7380" stopOpacity="0.75" />
            <stop offset="100%" stopColor="#24414c" stopOpacity="0.9" />
          </linearGradient>
        </defs>
        <path d="M20 4 C34 18 36 44 30 66 C27 76 23 82 20 86 C17 82 12 75 10 66 C5 44 7 18 20 4Z" fill="url(#feather-fill)" />
        <path d="M20 6 C21 36 21 64 20 98" stroke="#24414c" strokeWidth="1.4" fill="none" strokeLinecap="round" />
        {[22, 32, 42, 52, 62].map((y) => (
          <g key={y} stroke="rgba(251,248,241,.55)" strokeWidth="0.8" fill="none">
            <path d={'M20.5 ' + y + ' Q27 ' + (y - 3) + ' 32 ' + (y - 8)} />
            <path d={'M19.5 ' + (y + 3) + ' Q13 ' + y + ' 8.5 ' + (y - 4)} />
          </g>
        ))}
      </svg>

      {/* 迁徙航线：从「迹」的走之底末端飞向远处，小鸟沿线飞行 */}
      <svg
        viewBox="0 0 100 140"
        aria-hidden="true"
        className="absolute pointer-events-none overflow-visible"
        style={{ left: '1.78em', top: '-0.42em', width: '0.72em' }}
      >
        <path
          id="hero-route"
          d="M6 132 C46 130 82 104 86 58 C88 36 80 20 70 10"
          fill="none"
          stroke="#2c4a55"
          strokeOpacity="0.5"
          strokeWidth="1.3"
          strokeDasharray="3 4"
          strokeLinecap="round"
          className={still ? '' : 'hero-route-draw'}
        />
        <g>
          <path d="M-5 -3 Q-1 -1 0 0 Q-1 1 -5 3 M0 0 L-6 0" fill="none" stroke="#24414c" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          {still ? null : (
            <animateMotion dur="3.6s" begin="0.9s" fill="freeze" rotate="auto" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.45 0 0.25 1">
              <mpath href="#hero-route" />
            </animateMotion>
          )}
        </g>
        <circle cx="70" cy="10" r="2.2" fill="#b8432f" className={still ? '' : 'hero-route-end'} />
      </svg>

      {/* 朱红印章「羽声千里」 */}
      <svg
        viewBox="0 0 60 60"
        role="img"
        aria-label="羽声千里"
        className={'absolute pointer-events-none' + (still ? '' : ' hero-seal')}
        style={{ left: '-0.34em', top: '0.7em', width: '0.17em' }}
      >
        <rect x="3" y="3" width="54" height="54" rx="7" fill="#b8432f" filter="url(#hero-ink)" />
        <rect x="8" y="8" width="44" height="44" rx="4" fill="none" stroke="#fbf8f1" strokeOpacity="0.7" strokeWidth="1.2" />
        <g fill="#fbf8f1" fontFamily='"Kaiti SC","KaiTi","STKaiti",serif' fontWeight="700" fontSize="20" textAnchor="middle">
          <text x="40" y="27">羽</text>
          <text x="40" y="48">声</text>
          <text x="20" y="27">千</text>
          <text x="20" y="48">里</text>
        </g>
      </svg>
    </div>
  );
}

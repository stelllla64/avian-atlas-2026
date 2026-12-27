'use client';
import Link from 'next/link';
import { useRef, useSyncExternalStore } from 'react';
import { motion, useScroll, useTransform, type MotionValue } from 'framer-motion';
import type { Locale } from '@/lib/data/schema';
import { useJourney } from '@/stores/journeyStore';
import { FieldIcon } from '@/components/ui/FieldIcon';
import { SoundScape, type FieldSample } from './SoundScape';
import { HeroTitle } from './HeroTitle';

// SVG 动画节点也受偏好影响。首次接管沿用服务端结构，之后随系统设置更新。
const motionPreference = '(prefers-reduced-motion: reduce)';
function subscribeMotion(notify: () => void) {
  const media = window.matchMedia(motionPreference);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}
const readsReducedMotion = () => window.matchMedia(motionPreference).matches;
const initialMotionPreference = () => false;

interface HeroText {
  title: string;
  titleEn: string;
  subtitle: string;
  enter: string;
  endangeredCta: string;
  scrollHint: string;
}

/** 翅膀三帧外形，命令结构一致，方便 SVG 在帧之间平滑插值 */
const WING_UP = 'M50 32 Q35 8 4 6 Q28 20 46 34 Q50 37 54 34 Q72 20 96 6 Q65 8 50 32Z';
const WING_MID = 'M50 31 Q30 26 2 30 Q28 32 46 33 Q50 36 54 33 Q72 32 98 30 Q70 26 50 31Z';
const WING_DOWN = 'M50 30 Q35 40 8 52 Q30 36 46 32 Q50 35 54 32 Q70 36 92 52 Q65 40 50 30Z';

interface BirdSpec {
  size: number; // vw
  from: [number, number]; // vw, vh
  to: [number, number];
  flap: number; // 秒
  delay: number;
  tone: string;
  layer: 'back' | 'front';
}

const BIRDS: BirdSpec[] = [
  { size: 7.5, from: [8, 26], to: [78, 6], flap: 0.9, delay: 0, tone: '#2a3f4a', layer: 'front' },
  { size: 5, from: [18, 34], to: [86, 16], flap: 0.75, delay: 0.2, tone: '#34507a', layer: 'front' },
  { size: 3.6, from: [60, 22], to: [104, 4], flap: 0.65, delay: 0.4, tone: '#4a6676', layer: 'back' },
  { size: 2.6, from: [70, 30], to: [110, 14], flap: 0.55, delay: 0.1, tone: '#5f7d8a', layer: 'back' },
  { size: 2.1, from: [44, 18], to: [96, 0], flap: 0.5, delay: 0.3, tone: '#6f8c97', layer: 'back' },
];

function Bird({ spec, progress, still }: { spec: BirdSpec; progress: MotionValue<number>; still: boolean }) {
  const x = useTransform(progress, [0, 1], [spec.from[0] + 'vw', spec.to[0] + 'vw']);
  const y = useTransform(progress, [0, 1], [spec.from[1] + 'vh', spec.to[1] + 'vh']);
  const rotate = useTransform(progress, [0, 1], [-4, -14]);
  return (
    <motion.div className="absolute left-0 top-0 will-change-transform" style={{ x, y, rotate, width: spec.size + 'vw' }}>
      <div className={still ? '' : 'hero-bird-bob'} style={{ animationDelay: spec.delay + 's' }}>
        <svg viewBox="0 0 100 60" className="w-full h-auto overflow-visible" aria-hidden="true">
          <path d={WING_MID} fill={spec.tone}>
            {!still && (
              <animate
                attributeName="d"
                dur={spec.flap + 's'}
                begin={spec.delay + 's'}
                repeatCount="indefinite"
                values={[WING_MID, WING_UP, WING_MID, WING_DOWN, WING_MID].join(';')}
                calcMode="spline"
                keySplines="0.4 0 0.6 1;0.4 0 0.6 1;0.4 0 0.6 1;0.4 0 0.6 1"
              />
            )}
          </path>
          <ellipse cx="50" cy="33" rx="5" ry="3.2" fill={spec.tone} />
          <path d="M54 32 L60 30 L55 34Z" fill={spec.tone} />
        </svg>
      </div>
    </motion.div>
  );
}

/** 主页：滚动驱动的分层纸艺视差。标题夹在远山与中景之间，前景芦苇最快 */
export function ParallaxHero({ locale, text,samples }: { locale: Locale; text: HeroText; samples:FieldSample[] }) {
  const night=useJourney(s=>s.field);
  const sample=useJourney(s=>s.heroId);
  const ref = useRef<HTMLElement>(null);
  const reduce = useSyncExternalStore(subscribeMotion, readsReducedMotion, initialMotionPreference);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const p = scrollYProgress;
  const k = reduce ? 0 : 1;

  const skyY = useTransform(p, [0, 1], ['0%', 4 * k + '%']);
  const skyS = useTransform(p, [0, 1], [1.02, 1.02 + 0.08 * k]);
  const farY = useTransform(p, [0, 1], ['6%', 6 - 6 * k + '%']);
  const titleY = useTransform(p, [0, 1], ['0vh', -18 * k + 'vh']);
  const titleO = useTransform(p, [0, 0.75, 1], [1, 1 - 0.6 * k, 1 - k]);
  const mistY = useTransform(p, [0, 1], ['12%', 12 - 16 * k + '%']);
  const midY = useTransform(p, [0, 1], ['16%', 16 - 22 * k + '%']);
  const nearY = useTransform(p, [0, 1], ['10%', 10 - 26 * k + '%']);
  const nearS = useTransform(p, [0, 1], [1.04, 1.04 + 0.12 * k]);

  const layer = 'absolute inset-0 w-full h-full object-cover object-bottom select-none pointer-events-none';
  const back = BIRDS.filter((b) => b.layer === 'back');
  const front = BIRDS.filter((b) => b.layer === 'front');

  return (
    <section ref={ref} data-sample={sample} aria-labelledby="hero-title" className={`hero-frame relative -mt-16 ${night?"is-night":""}`}>
      <div className="hero-window sticky top-0 overflow-hidden bg-[#dfeaf1]">
        <motion.img src="/home/sky.webp" alt="" className={layer + ' object-top'} style={{ y: skyY, scale: skyS }} />
        <div className="absolute inset-0 pointer-events-none">
          {back.map((b) => (
            <Bird key={b.from.join()} spec={b} progress={p} still={reduce} />
          ))}
        </div>
        <motion.img src="/home/far.webp" alt="" className={layer} style={{ y: farY }} />

        <motion.div
          className="hero-type absolute inset-x-0 top-[24vh] flex flex-col items-center text-center pointer-events-none"
          style={{ y: titleY, opacity: titleO }}
        >
          <HeroTitle title={text.title} still={reduce} />
          <p className="mt-1 opacity-0 text-[3.2vw] sm:text-[1.6vw] tracking-[0.6em] text-[#2a4a58] font-medium font-sans uppercase [text-shadow:0_1px_8px_rgba(251,248,241,0.9)]">
            {text.titleEn}
          </p>
        </motion.div>

        <motion.img src="/home/mist.webp" alt="" className={layer + ' hero-haze'} style={{ y: mistY }} />

        <motion.div
          aria-hidden
          className="hero-type absolute inset-x-0 top-[24vh] flex flex-col items-center text-center pointer-events-none"
          style={{ y: titleY, opacity: titleO }}
        >
          <p className="hero-art invisible"><span className="hero-title hand font-bold leading-none block">{text.title}</span></p>
          <p className="mt-1 text-[3.2vw] sm:text-[1.6vw] tracking-[0.6em] text-[#2a4a58] font-medium font-sans uppercase [text-shadow:0_1px_8px_rgba(251,248,241,0.9)]">
            {text.titleEn}
          </p>
        </motion.div>
        <motion.img src="/home/mid.webp" alt="" className={layer} style={{ y: midY }} />
        <motion.img src="/home/near.webp" alt="" className={layer} style={{ y: nearY, scale: nearS }} />

        <div className="absolute inset-0 pointer-events-none">
          {front.map((b) => (
            <Bird key={b.from.join()} spec={b} progress={p} still={reduce} />
          ))}
        </div>

        <div className="hero-light" aria-hidden="true"><div className="flight-art" /></div>
        <div className="hero-ink-wash" aria-hidden="true" />

        <SoundScape locale={locale} samples={samples} title={text.enter}>{(preview)=>
        <motion.div className="day-entry" aria-hidden={night} inert={night}>
          <p className="day-brand">{text.subtitle}</p>
          <div className="day-links">
            <Link href={'/' + locale + '/atlas'} className="field-action"><FieldIcon name="map" size={20}/>{text.enter}</Link>
            {preview}
          </div>
          <Link href={'/'+locale+'/endangered'} className="day-extra">{text.endangeredCta}<FieldIcon name="arrow" size={16}/></Link>
        </motion.div>
        }</SoundScape>
        <span className="hero-scroll-hint hero-hint" aria-hidden="true">{text.scrollHint} ↓</span>
      </div>
    </section>
  );
}

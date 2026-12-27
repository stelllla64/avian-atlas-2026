'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useJourney } from '@/stores/journeyStore';
import { BirdName } from '@/components/bird/BirdName';
import { FieldIcon } from '@/components/ui/FieldIcon';
import type { Audio, IndexEntry, Locale } from '@/lib/data/schema';

export type FieldSample = Pick<IndexEntry, 'id' | 'illustration' | 'names'> & { audio: Audio };
const SEGMENTS: Record<string, number> = { 'alcedo-atthis': 3.73, 'alauda-arvensis': 10.15 };
const LENGTH = 3;
const BARS = 142;

/** 从本地原声逐段计算 3 秒的实际振幅；展示的是时间波形，不是识别结果。 */
function PreviewSignal({ src, offset, progress }: { src: string; offset: number; progress: number }) {
  const [bars, setBars] = useState<number[]>([]);
  useEffect(() => {
    const ac = new AbortController();
    (async () => {
      const data = await (await fetch(src, { signal: ac.signal })).arrayBuffer();
      const audio = await new OfflineAudioContext(1, 1, 24000).decodeAudioData(data);
      const pcm = audio.getChannelData(0);
      const width = Math.floor((LENGTH * audio.sampleRate) / BARS);
      const a = Array.from({ length: BARS }, (_, i) => {
        const from = Math.floor(offset * audio.sampleRate) + i * width;
        let sum = 0;
        for (let j = from; j < from + width; j++) sum += (pcm[j] ?? 0) ** 2;
        return Math.sqrt(sum / width);
      });
      const max = Math.max(0.001, ...a);
      if (!ac.signal.aborted) setBars(a.map((v) => 1 + Math.pow(v / max, 0.7) * 27));
    })().catch(() => {
      /* 不支持 Web Audio 时仍可播放并显示时间轴 */
    });
    return () => ac.abort();
  }, [src, offset]);
  return (
    <svg viewBox="0 0 568 64" preserveAspectRatio="none" aria-hidden="true" className="call-wave">
      <path d="M0 32H568" stroke="currentColor" opacity=".4" strokeWidth=".8" />
      {bars.map((h, i) => (
        <path
          key={i}
          d={'M' + (i * 4 + 2) + ' ' + (32 - h) + 'v' + 2 * h}
          stroke={i / BARS < progress ? '#ffc999' : '#b9ded7'}
          strokeWidth="2"
          strokeLinecap="round"
        />
      ))}
      <path d={'M' + progress * 568 + ' 1v62'} stroke="#efa57c" strokeWidth="2.2" />
    </svg>
  );
}

export function SoundScape({
  locale,
  samples,
  title,
  children,
}: {
  locale: Locale;
  samples: FieldSample[];
  title: string;
  children: (button: ReactNode) => ReactNode;
}) {
  const id = useJourney((s) => s.heroId);
  const field = useJourney((s) => s.field);
  const bird = samples.find((s) => s.id === id) ?? samples[0];
  const zh = locale === 'zh';
  const a = useRef<HTMLAudioElement>(null);
  const [playing, play] = useState(false);
  const [elapsed, tick] = useState(0);
  const [error, fail] = useState(false);
  const start = SEGMENTS[bird?.id] ?? 0;
  useEffect(() => {
    const audio = a.current;
    return () => {
      audio?.pause();
    };
  }, [id]);
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const step = () => {
      const audio = a.current;
      if (!audio) return;
      const time = audio.currentTime - start;
      if (time >= LENGTH) {
        audio.pause();
        tick(LENGTH);
        return;
      }
      tick(Math.max(time, 0));
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, start]);
  function switchTo(next: string) {
    a.current?.pause();
    play(false);
    tick(0);
    fail(false);
    useJourney.setState({ heroId: next });
  }
  function leave() {
    switchTo(bird.id);
    useJourney.setState({ field: false });
  }
  function toggle() {
    const audio = a.current;
    if (!audio) return;
    if (!field) useJourney.setState({ field: true });
    if (!audio.paused) {
      audio.pause();
      return;
    }
    if (!elapsed || elapsed >= LENGTH - 0.02) {
      audio.currentTime = start;
      tick(0);
    }
    fail(false);
    void audio.play().catch((err) => {
      if (err.name !== 'AbortError') fail(true);
    });
  }
  if (!bird) return null;
  const url = '/' + locale + '/species/' + bird.id;
  return (
    <>
      <audio
        key={bird.id}
        preload="metadata"
        src={bird.audio.src}
        ref={a}
        onPlay={() => play(true)}
        onPause={() => play(false)}
        onTimeUpdate={(e) => {
          if (e.currentTarget.currentTime >= start + LENGTH) {
            e.currentTarget.pause();
            tick(LENGTH);
          }
        }}
      />
      {children(
        <button type="button" className="day-preview" data-testid="day-listen" onClick={toggle} hidden={field}>
          <FieldIcon name="sound" size={21} />
          {zh ? '听 3 秒鸟鸣' : 'Listen · 3s'}
        </button>,
      )}
      {field && (
        <div className="evening-stage" aria-label={zh ? '听音示例' : 'Field recordings'}>
          <button type="button" className="day-back" onClick={leave}>
            <FieldIcon name="back" size={17} />
            {zh ? '回到晨景' : 'Day scene'}
          </button>
          <div className="call-words">
            <p className="call-caption">
              {zh ? '自然原声  /  试听' : 'FIELD RECORDING'}
              <span />
            </p>
            <h2 className="hand">{zh ? '先听一声。' : 'Listen closely.'}</h2>
            <p>{zh ? '从一段鸟鸣，找到它生活的地方。' : 'Follow a call back to its habitat.'}</p>
            <div className="call-samples">
              {samples.map((s) => (
                <button key={s.id} type="button" aria-pressed={s.id === bird.id} onClick={() => switchTo(s.id)}>
                  <BirdName names={s.names} locale={locale} />
                </button>
              ))}
            </div>
            <div className="call-controls">
              <button onClick={toggle} type="button" className="field-secondary">
                <FieldIcon name={playing ? 'pause' : elapsed >= 3 ? 'repeat' : 'play'} />
                {playing
                  ? zh
                    ? '暂停'
                    : 'Pause'
                  : elapsed >= 3
                    ? zh
                      ? '重听'
                      : 'Replay'
                    : zh
                      ? '试听'
                      : 'Listen'}
              </button>
              <Link
                href={'/' + locale + '/listen'}
                data-testid="analyse-preview"
                transitionTypes={['from-field']}
                className="field-action"
                onClick={() => {
                  a.current?.pause();
                  useJourney.setState({ pendingSample: bird.id });
                }}
              >
                {zh ? '分析这段示例' : 'Identify call'} <FieldIcon name="arrow" size={17} />
              </Link>
            </div>
            {error && (
              <p role="alert">
                {zh ? '播放失败，可重试或直接进入图鉴。' : 'Could not play. Retry or open the atlas.'}
              </p>
            )}
          </div>
          <Link
            className="evening-moon"
            href={url}
            aria-label={(zh ? '打开图鉴：' : 'Open profile: ') + bird.names[locale]}
            title={title}
          >
            {/* 当作纸本月面展示原画，不裁掉尾羽和长喙。 */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img key={bird.id} src={bird.illustration ?? '/placeholder.svg'} alt="" />
          </Link>
          <div className="call-track">
            <Link href={url}>
              <BirdName names={bird.names} locale={locale} />
              <FieldIcon name="arrow" size={16} />
            </Link>
            <div className="call-time">
              <span>0:0{Math.floor(elapsed)}</span>
              <PreviewSignal key={bird.id} src={bird.audio.src} offset={start} progress={elapsed / LENGTH} />
              <span>0:03</span>
            </div>
            <a href={bird.audio.source} target="_blank" rel="noopener noreferrer" className="call-source">
              {bird.audio.author}
              <br />
              {bird.audio.license} ↗
            </a>
          </div>
        </div>
      )}
    </>
  );
}

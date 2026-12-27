'use client';
import { useEffect, useRef } from 'react';
import type { Locale } from '@/lib/data/schema';
import { FieldIcon } from '@/components/ui/FieldIcon';
export interface SoundClip {
  data: Blob | string;
  duration: number;
  columns: Float32Array[];
}
// 只在当前标签记录播放头，录音被替换时可一并回收。
const positions = new WeakMap<SoundClip, number>();
export function ClipReview({
  clip,
  locale,
  marks,
}: {
  clip: SoundClip;
  locale: Locale;
  marks: { start: number; end: number }[];
}) {
  const player = useRef<HTMLAudioElement>(null);
  const end = useRef<number | null>(null);
  useEffect(() => {
    const audio = player.current;
    if (!audio) return;
    const src = typeof clip.data === 'string' ? clip.data : URL.createObjectURL(clip.data);
    audio.src = src;
    end.current = null;
    const restore = () => {
      const p = positions.get(clip) ?? 0;
      if (p > 0 && p < audio.duration) audio.currentTime = p;
    };
    audio.addEventListener('loadedmetadata', restore);
    return () => {
      audio.removeEventListener('loadedmetadata', restore);
      audio.pause();
      audio.removeAttribute('src');
      if (typeof clip.data !== 'string') URL.revokeObjectURL(src);
    };
  }, [clip]);
  return (
    <div className="review-call">
      <audio
        controls
        preload="metadata"
        ref={player}
        aria-label={locale === 'zh' ? '复听原录音' : 'Review recording'}
        onTimeUpdate={(e) => {
          const a = e.currentTarget;
          if (a.src) positions.set(clip, a.currentTime);
          if (end.current !== null && a.currentTime >= end.current) {
            end.current = null;
            a.pause();
          }
        }}
        onPause={() => {
          end.current = null;
        }}
      />
      {marks.length > 0 && (
        <div className="call-marks">
          {marks.map(({ start, end: until }, i) => (
            <button
              type="button"
              key={i}
              onClick={() => {
                const el = player.current;
                if (!el) return;
                el.currentTime = start;
                end.current = Math.min(clip.duration, until);
                void el.play().catch(() => undefined);
              }}
            >
              <FieldIcon name="play" size={13} />
              {start.toFixed(1)} – {Math.min(clip.duration, until).toFixed(1)} s
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

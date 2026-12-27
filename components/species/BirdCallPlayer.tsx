'use client';
import { useEffect, useRef, useState } from 'react';

interface BirdCallPlayerProps {
  src: string;
  credit: string;
  source: string;
  labels: { play: string; pause: string; title: string };
}

/** 鸟鸣播放器：Web Audio 实时频谱，未播放时显示静态基线 */
export function BirdCallPlayer({ src, credit, source, labels }: BirdCallPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctxRef = useRef<{ ctx: AudioContext; analyser: AnalyserNode } | null>(null);
  const rafRef = useRef(0);
  const [playing, setPlaying] = useState(false);

  const draw = () => {
    const c = canvasRef.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    const w = c.width, h = c.height;
    const audio = audioRef.current;
    // 每帧读取实际播放位置，避免动画回调一直使用点击播放时的进度。
    const progress = audio?.duration && !audio.ended ? audio.currentTime / audio.duration : 0;
    g.clearRect(0, 0, w, h);
    const bars = 48;
    const data = new Uint8Array(ctxRef.current?.analyser.frequencyBinCount ?? bars);
    ctxRef.current?.analyser.getByteFrequencyData(data);
    const step = Math.max(1, Math.floor(data.length / bars));
    const bw = w / bars;
    for (let i = 0; i < bars; i++) {
      const v = ctxRef.current ? data[i * step] / 255 : 0;
      const bh = Math.max(2, v * h * 0.9);
      g.fillStyle = i / bars < progress ? 'rgba(20,150,160,0.85)' : 'rgba(60,80,90,0.25)';
      g.fillRect(i * bw + 1, (h - bh) / 2, bw - 2, bh);
    }
    if (audio && !audio.paused && !audio.ended) rafRef.current = requestAnimationFrame(draw);
  };

  useEffect(() => {
    const audio = audioRef.current;
    draw();
    return () => {
      cancelAnimationFrame(rafRef.current);
      audio?.pause();
      // Next 的页面缓存可能只隐藏节点。真实卸载才释放与该元素绑定的音频上下文。
      if (audio && !audio.isConnected && ctxRef.current) {
        void ctxRef.current.ctx.close();
        ctxRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅初始化绘制
  }, []);

  const toggle = async () => {
    const a = audioRef.current;
    if (!a) return;
    if (!ctxRef.current) {
      try {
        const ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        ctx.createMediaElementSource(a).connect(analyser);
        analyser.connect(ctx.destination);
        ctxRef.current = { ctx, analyser };
      } catch {
        ctxRef.current = null;
      }
    }
    if (a.paused) {
      await ctxRef.current?.ctx.resume();
      await a.play().catch(() => undefined);
    } else a.pause();
  };

  return (
    <div className="glass-panel rounded-[var(--radius-card)] p-4" data-testid="bird-call">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? labels.pause : labels.play}
          className="focus-ring grid size-10 shrink-0 place-items-center rounded-full border border-teal/40 bg-teal/10 text-teal transition hover:bg-teal/20"
        >
          {playing ? (
            <svg viewBox="0 0 16 16" className="size-4" fill="currentColor" aria-hidden><rect x="3" y="2" width="3.5" height="12" rx="1" /><rect x="9.5" y="2" width="3.5" height="12" rx="1" /></svg>
          ) : (
            <svg viewBox="0 0 16 16" className="size-4 translate-x-px" fill="currentColor" aria-hidden><path d="M4 2.5v11a.5.5 0 0 0 .77.42l8.5-5.5a.5.5 0 0 0 0-.84l-8.5-5.5A.5.5 0 0 0 4 2.5z" /></svg>
          )}
        </button>
        <div className="min-w-0 flex-1">
          <p className="mono text-[11px] uppercase tracking-[0.18em] text-ink-faint">{labels.title}</p>
          <canvas ref={canvasRef} width={480} height={48} className="mt-1 h-12 w-full" aria-hidden />
        </div>
      </div>
      <audio
        ref={audioRef}
        src={src}
        preload="none"
        crossOrigin="anonymous"
        onPlay={() => { setPlaying(true); cancelAnimationFrame(rafRef.current); draw(); }}
        onPause={() => { setPlaying(false); cancelAnimationFrame(rafRef.current); draw(); }}
        onEnded={() => { setPlaying(false); cancelAnimationFrame(rafRef.current); draw(); }}
      />
      <a href={source} target="_blank" rel="noopener noreferrer" className="mt-2 block text-xs text-ink-faint hover:text-vermilion">
        {credit}
      </a>
    </div>
  );
}

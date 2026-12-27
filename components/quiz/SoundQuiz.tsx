'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { Audio, IndexEntry, Locale } from '@/lib/data/schema';
import { messagesFor } from '@/lib/i18n/messages';
import { audioCredit, fmt } from '@/lib/i18n/dictionary';
import { makeRound, scoreFor, seededRandom, type Difficulty, type QuizQuestion } from '@/lib/data/quiz';
import { useTaskValue } from '@/components/layout/Journey';
import { useJourney } from '@/stores/journeyStore';
import { Button } from '@/components/ui/Button';
import { BirdName } from '@/components/bird/BirdName';
import { birdNameText } from '@/lib/i18n/birdName';

function clock(sec: number): string {
  const v = Number.isFinite(sec) ? Math.max(0, Math.floor(sec)) : 0;
  return Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0');
}

interface Answer {
  question: QuizQuestion;
  picked: string;
  ok: boolean;
}

type Phase = 'menu' | 'playing' | 'result';

const bestKey = (d: Difficulty) => `avian-quiz-best-${d}`;

function readBest(d: Difficulty): number {
  try {
    return Number(localStorage.getItem(bestKey(d))) || 0;
  } catch {
    return 0;
  }
}

export function SoundQuiz({
  species,
  audio,
  locale,
}: {
  species: IndexEntry[];
  audio: Record<string, Audio>;
  locale: Locale;
}) {
  const m = messagesFor(locale);
  const t = m.quiz;
  const byId = useMemo(() => new Map(species.map((s) => [s.id, s])), [species]);
  const withAudio = useMemo(() => species.filter((s) => audio[s.id]), [species, audio]);

  const [phase, setPhase] = useTaskValue<Phase>('quiz.phase','menu');
  const [difficulty, setDifficulty] = useTaskValue<Difficulty>('quiz.difficulty','easy');
  const [round, setRound] = useTaskValue<QuizQuestion[]>('quiz.round',[]);
  const [index, setIndex] = useTaskValue('quiz.index',0);
  const [answers, setAnswers] = useTaskValue<Answer[]>('quiz.answers',[]);
  const [score, setScore] = useTaskValue('quiz.score',0);
  const [streak, setStreak] = useTaskValue('quiz.streak',0);
  const [best, setBest] = useState(0);
  const [beatBest, setBeatBest] = useTaskValue('quiz.beatBest',false);
  const [lastPoints, setLastPoints] = useTaskValue('quiz.lastPoints',0);
  useEffect(()=>{
    useJourney.setState({quizLabel:phase==='playing'?(locale==='zh'?'第 '+(index+1)+' 题':'question '+(index+1)):phase==='result'?t.resultTitle:t.title});
  },[index,locale,phase,t.title,t.resultTitle]);
  const autoPlay=useRef(false);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    // 音量偏好保存在本机，下次进来沿用
    try {
      const v = Number(localStorage.getItem('avian-quiz-volume'));
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (localStorage.getItem('avian-quiz-volume') !== null && Number.isFinite(v)) setVolume(Math.min(1, Math.max(0, v)));
    } catch {
      // 隐私模式下读不到，用默认值
    }
  }, []);

  useEffect(() => {
    const el = audioRef.current;
    if (el) {
      el.volume = volume;
      el.muted = muted;
    }
  });

  const changeVolume = (v: number) => {
    const next = Math.min(1, Math.max(0, v));
    setVolume(next);
    setMuted(next === 0);
    try {
      localStorage.setItem('avian-quiz-volume', String(next));
    } catch {
      // 忽略
    }
  };

  // 播放时逐帧刷新进度，比 timeupdate 事件更顺滑
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const el = audioRef.current;
      if (el) setPos(el.currentTime);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  useEffect(() => {
    // localStorage 只在浏览器可用，挂载后再读取
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBest(readBest(difficulty));
  }, [difficulty]);

  const question = round[index];
  const answered = answers.length > index;
  const current = answered ? answers[index] : null;
  const answerSp = question ? byId.get(question.answer) : undefined;
  const clip = question ? audio[question.answer] : undefined;

  const toggle = () => {
    const el = audioRef.current;
    if (!el) return;
    if (!el.paused) {
      el.pause();
      return;
    }
    if (el.ended) el.currentTime = 0;
    el.play().catch(() => setPlaying(false));
  };

  const restart = () => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    setPos(0);
    el.play().catch(() => setPlaying(false));
  };

  const seek = (ratio: number) => {
    const el = audioRef.current;
    if (!el || !dur) return;
    el.currentTime = Math.max(0, Math.min(1, ratio)) * dur;
    setPos(el.currentTime);
  };

  useEffect(() => {
    if (phase !== 'playing' || !clip) return;
    const el = audioRef.current;
    if (!el) return;
    setPos(0);
    setDur(0);
    el.load();
    if(autoPlay.current)void el.play().catch(() => setPlaying(false));
    autoPlay.current=false;
    return ()=>{el.pause()};
  }, [phase, clip]);

  const start = () => {
    autoPlay.current=true;
    setRound(makeRound(withAudio, species, difficulty, seededRandom(Date.now())));
    setIndex(0);
    setAnswers([]);
    setScore(0);
    setStreak(0);
    setBeatBest(false);
    setPhase('playing');
  };

  const pick = (id: string) => {
    if (!question || answered) return;
    const ok = id === question.answer;
    const newStreak = ok ? streak + 1 : 0;
    const points = scoreFor(ok, newStreak);
    setAnswers((a) => [...a, { question, picked: id, ok }]);
    setStreak(newStreak);
    setScore((s) => s + points);
    setLastPoints(points);
  };

  const next = () => {
    audioRef.current?.pause();
    if (index + 1 < round.length) {
      autoPlay.current=true;
      setIndex(index + 1);
      return;
    }
    if (score > best) {
      setBest(score);
      setBeatBest(true);
      try {
        localStorage.setItem(bestKey(difficulty), String(score));
      } catch {
        // 隐私模式下无法保存，忽略
      }
    }
    setPhase('result');
  };

  if (phase === 'menu') {
    return (
      <section className="rounded-2xl border border-line bg-paper-light/80 p-6 sm:p-8 space-y-6" data-testid="quiz-menu">
        <div className="grid gap-3 sm:grid-cols-2">
          {(['easy', 'hard'] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDifficulty(d)}
              aria-pressed={difficulty === d}
              className={
                'text-left rounded-xl border-[1.5px] p-4 transition-colors ' +
                (difficulty === d ? 'border-teal bg-teal/10' : 'border-line hover:border-ink-soft')
              }
            >
              <div className="font-medium">{t[d]}</div>
              <div className="text-sm text-ink-soft mt-1">{t[d === 'easy' ? 'easyDesc' : 'hardDesc']}</div>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-4">
          <Button size="lg" onClick={start} disabled={withAudio.length === 0} data-testid="quiz-start">
            {t.start}
          </Button>
          <span className="text-sm text-ink-soft">
            {t.best} {best}
          </span>
        </div>
      </section>
    );
  }

  if (phase === 'result') {
    const correct = answers.filter((a) => a.ok).length;
    const total = answers.length || 1;
    const rank = t.rank[Math.min(3, Math.floor((correct / total) * 4))];
    return (
      <section className="rounded-2xl border border-line bg-paper-light/80 p-6 sm:p-8 space-y-6" data-testid="quiz-result">
        <div className="text-center space-y-2">
          <h2 className="hand text-3xl">{t.resultTitle}</h2>
          <p className="text-lg">{fmt(t.result, { correct, total: answers.length, score })}</p>
          <p className="text-teal font-medium">{rank}</p>
          {beatBest && <p className="text-sm text-amber-700">{t.newBest}</p>}
        </div>
        <div>
          <h3 className="text-sm font-medium mb-2">{t.review}</h3>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {answers.map((a, i) => {
              const sp = byId.get(a.question.answer);
              if (!sp) return null;
              return (
                <li key={i} className="flex items-center gap-3 px-4 py-2 text-sm">
                  <span className={a.ok ? 'text-teal' : 'text-red-700'} aria-hidden>
                    {a.ok ? '✓' : '✗'}
                  </span>
                  <span className="flex-1">
                    <BirdName names={sp.names} locale={locale} />
                  </span>
                  <Link href={`/${locale}/species/${sp.id}`} className="text-teal hover:underline">
                    {t.open}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="flex justify-center">
          <Button size="lg" onClick={() => setPhase('menu')}>
            {t.again}
          </Button>
        </div>
      </section>
    );
  }

  if (!question || !answerSp || !clip) return null;

  return (
    <section className="rounded-2xl border border-line bg-paper-light/80 p-6 sm:p-8 space-y-6" data-testid="quiz-playing">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <span className="font-medium">{fmt(t.question, { n: index + 1, total: round.length })}</span>
        <span className="flex gap-4 text-ink-soft">
          <span>
            {t.score} <b className="text-ink">{score}</b>
          </span>
          <span>
            {t.streak} <b className="text-ink">{streak}</b>
          </span>
          <span>
            {t.best} <b className="text-ink">{best}</b>
          </span>
        </span>
      </div>
      <div className="h-1 rounded-full bg-line overflow-hidden">
        <div className="h-full bg-teal transition-all" style={{ width: `${((index + (answered ? 1 : 0)) / round.length) * 100}%` }} />
      </div>

      <div className="flex flex-col items-center gap-4">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? t.pause : pos > 0 ? t.resume : t.play}
          className={
            'relative h-24 w-24 rounded-full bg-teal text-paper-light shadow-[0_8px_30px_-8px_rgba(47,111,107,0.6)] transition-transform hover:scale-105 ' +
            (playing ? 'quiz-pulse' : '')
          }
          data-testid="quiz-play"
        >
          {playing ? (
            <svg viewBox="0 0 24 24" className="mx-auto h-10 w-10" fill="currentColor" aria-hidden>
              <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" className="mx-auto h-10 w-10 translate-x-0.5" fill="currentColor" aria-hidden>
              <path d="M8 5v14l11-7z" />
            </svg>
          )}
          {playing && <span className="absolute inset-0 rounded-full border-2 border-teal animate-ping" aria-hidden />}
        </button>
        <div className="w-full max-w-md space-y-1.5">
          <div
            role="slider"
            tabIndex={0}
            aria-label={t.progress}
            aria-valuemin={0}
            aria-valuemax={Math.round(dur)}
            aria-valuenow={Math.round(pos)}
            aria-valuetext={clock(pos) + ' / ' + clock(dur)}
            className="group relative h-4 cursor-pointer touch-none"
            onPointerDown={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              seek((e.clientX - r.left) / r.width);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') seek((pos + 5) / (dur || 1));
              else if (e.key === 'ArrowLeft') seek((pos - 5) / (dur || 1));
              else if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                toggle();
              }
            }}
            data-testid="quiz-progress"
          >
            <div className="absolute inset-x-0 h-1 rounded-full bg-line" style={{ top: 'calc(50% - 2px)' }} />
            <div
              className="absolute left-0 h-1 rounded-full bg-teal"
              style={{ top: 'calc(50% - 2px)', width: `${dur ? (pos / dur) * 100 : 0}%` }}
            />
            <div
              className="absolute h-3 w-3 rounded-full bg-teal ring-4 ring-teal/15 transition-transform group-hover:scale-125"
              style={{ top: 'calc(50% - 6px)', left: `calc(${dur ? (pos / dur) * 100 : 0}% - 6px)` }}
              aria-hidden
            />
          </div>
          <div className="flex items-center justify-between text-xs text-ink-faint tabular-nums">
            <span>{clock(pos)}</span>
            <button type="button" onClick={restart} className="text-ink-soft hover:text-teal" data-testid="quiz-restart">
              ↺ {t.replay}
            </button>
            <span>{clock(dur)}</span>
          </div>
          <div className="flex items-center justify-center gap-2 pt-1 text-ink-soft">
            <button
              type="button"
              onClick={() => (muted || volume === 0 ? changeVolume(volume || 0.6) : setMuted(true))}
              aria-label={muted ? t.unmute : t.mute}
              title={muted ? t.unmute : t.mute}
              className="grid h-7 w-7 place-items-center rounded-full hover:bg-teal/10 hover:text-teal focus-ring"
              data-testid="quiz-mute"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke="none" />
                {muted || volume === 0 ? (
                  <path d="M16 9.5l5 5M21 9.5l-5 5" />
                ) : (
                  <>
                    <path d="M15.5 9a4 4 0 0 1 0 6" />
                    {volume > 0.5 && <path d="M18 6.5a7.5 7.5 0 0 1 0 11" />}
                  </>
                )}
              </svg>
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => changeVolume(Number(e.target.value))}
              aria-label={t.volume}
              aria-valuetext={Math.round((muted ? 0 : volume) * 100) + '%'}
              className="quiz-volume w-28"
              style={{ ['--v' as string]: (muted ? 0 : volume) * 100 + '%' }}
              data-testid="quiz-volume"
            />
            <span className="w-8 text-right text-xs tabular-nums text-ink-faint">{Math.round((muted ? 0 : volume) * 100)}</span>
          </div>
        </div>
        <audio
          ref={audioRef}
          src={clip.src}
          preload="auto"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 0)}
          onEnded={(e) => {
            setPlaying(false);
            setPos(e.currentTarget.duration || 0);
          }}
        />
      </div>

      <div>
        <h2 className="text-sm font-medium mb-3">{t.pickOne}</h2>
        <div className="grid grid-cols-2 gap-3">
          {question.options.map((id) => {
            const sp = byId.get(id);
            if (!sp) return null;
            const isAnswer = id === question.answer;
            const isPicked = current?.picked === id;
            const tone = !answered
              ? 'border-line hover:border-teal hover:-translate-y-0.5'
              : isAnswer
                ? 'border-teal bg-teal/10'
                : isPicked
                  ? 'border-red-600 bg-red-50 opacity-80'
                  : 'border-line opacity-50';
            return (
              <button
                key={id}
                type="button"
                onClick={() => pick(id)}
                disabled={answered}
                className={'flex items-center gap-3 rounded-xl border-[1.5px] bg-paper-light p-2 text-left transition-all ' + tone}
                data-testid={`quiz-option-${id}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={sp.illustration ?? sp.thumb ?? '/placeholder.svg'}
                  alt=""
                  className="h-16 w-16 shrink-0 rounded-lg object-cover bg-paper-deep"
                  loading="lazy"
                />
                <span className="text-sm leading-snug">
                  <BirdName names={sp.names} locale={locale} />
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {answered && current && (
        <div className="rounded-xl border border-line bg-paper p-4 space-y-2" data-testid="quiz-feedback" aria-live="polite">
          <p className={current.ok ? 'text-teal font-medium' : 'text-red-700 font-medium'}>
            {current.ok
              ? fmt(t.correct, { points: lastPoints })
              : fmt(t.wrong, { name: birdNameText(answerSp.names, locale) })}
          </p>
          <p className="text-xs text-ink-soft">
            <Link href={`/${locale}/species/${answerSp.id}`} className="text-teal hover:underline mr-2">
              {t.open}
            </Link>
            <a href={clip.source} target="_blank" rel="noopener noreferrer" className="hover:underline">
              {audioCredit(m.species.audioCredit, clip, locale)}
            </a>
          </p>
          <div className="flex justify-end">
            <Button onClick={next} data-testid="quiz-next">
              {index + 1 < round.length ? t.next : t.finish}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

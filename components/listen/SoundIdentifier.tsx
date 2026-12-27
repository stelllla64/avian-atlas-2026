'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Audio, IndexEntry, Locale } from '@/lib/data/schema';
import { messagesFor } from '@/lib/i18n/messages';
import { audioCredit, fmt } from '@/lib/i18n/dictionary';
import {
  buildLatinIndex,
  atlasWindowScores,
  ambiguousPair,
  leadingBackground,
  displayCommonName,
  isUncertain,
  MAX_SECONDS,
  SAMPLE_RATE,
  strongestSegments,
  topPredictions,
  usesModelSynonym,
  type BirdnetPred,
  type BirdnetSegment,
} from '@/lib/data/birdnet';
import { decodeToPcm, spectrogram } from './audio';
import { SpeciesCard } from '@/components/ui/SpeciesCard';
import { Button } from '@/components/ui/Button';
import { BirdCallPlayer } from '@/components/species/BirdCallPlayer';
import Link from 'next/link';
import { useJourney } from '@/stores/journeyStore';
import { MapLink, useTaskValue } from '@/components/layout/Journey';
import { ClipReview, type SoundClip } from './ClipReview';
import { BirdName } from '@/components/bird/BirdName';
import { FieldIcon } from '@/components/ui/FieldIcon';
import { Evidence, useEvidence } from '@/components/identify/Evidence';
import { modelHeaders } from '@/stores/settingsStore';

type Status = 'loading' | 'ready' | 'recording' | 'running' | 'done' | 'error';
const SAMPLES = ['accipiter-nisus', 'alauda-arvensis', 'alcedo-atthis','passer-montanus','grus-virgo','charadrius-dubius'];
const LOAD_TIMEOUT_MS = 120_000;

function workerUrl(locale: Locale) {
  const root = process.env.NEXT_PUBLIC_BIRDNET_ROOT ?? '/models';
  return (
    '/birdnet/birdnet-worker.js?tf=/birdnet/tf.min.js&root=' +
    encodeURIComponent(root) +
    '&labels=/birdnet/labels&lang=' +
    (locale === 'zh' ? 'zh_cn' : 'en_us')
  );
}

/** 声谱图：浅底上用青绿到靛蓝表示能量，叠加第一名鸣叫最明显的片段 */
function drawSpectrogram(
  canvas: HTMLCanvasElement,
  cols: Float32Array[],
  duration: number,
  marks: { start: number; end: number }[],
) {
  const g = canvas.getContext('2d');
  if (!g || cols.length === 0) return;
  const bins = cols[0].length;
  canvas.width = cols.length;
  canvas.height = bins;
  const img = g.createImageData(cols.length, bins);
  const bg = [250, 247, 240];
  const lo = [86, 160, 160];
  const hi = [36, 52, 110];
  for (let x = 0; x < cols.length; x++) {
    for (let y = 0; y < bins; y++) {
      const v = cols[x][y];
      const a = Math.min(1, v * 1.15);
      const t = Math.min(1, Math.max(0, (v - 0.35) / 0.65));
      const c = [0, 1, 2].map((k) => lo[k] + (hi[k] - lo[k]) * t);
      const i = ((bins - 1 - y) * cols.length + x) * 4;
      for (let k = 0; k < 3; k++) img.data[i + k] = bg[k] + (c[k] - bg[k]) * a;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  g.fillStyle = 'rgba(201, 140, 46, 0.22)';
  g.strokeStyle = 'rgba(201, 140, 46, 0.85)';
  for (const m of marks) {
    const x0 = (m.start / duration) * cols.length;
    const x1 = (Math.min(m.end, duration) / duration) * cols.length;
    g.fillRect(x0, 0, x1 - x0, bins);
    g.strokeRect(x0 + 0.5, 0.5, x1 - x0 - 1, bins - 1);
  }
}

interface Explain {
  text: string;
  local: boolean;
}

export function SoundIdentifier({
  species,
  audio,
  locale,
}: {
  species: IndexEntry[];
  audio: Record<string, Audio>;
  locale: Locale;
}) {
  const m = messagesFor(locale);
  const t = m.listen;
  const sp = m.species;
  const byId = useMemo(() => new Map(species.map((s) => [s.id, s])), [species]);
  const latin = useMemo(() => buildLatinIndex(species), [species]);
  const zh=locale==='zh';
  const pending=useJourney(s=>s.pendingSample);
  const [clip,setClip]=useTaskValue<SoundClip|null>('listen.clip',null);
  const [status, setStatus] = useState<Status>(clip?'done':'loading');
  const [specReady, setSpecReady] = useState(!!clip);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [seconds, setSeconds] = useState(Math.round(clip?.duration??0));
  const [pooled, setPooled] = useTaskValue<BirdnetPred[]>('listen.pooled',[]);
  const [segments, setSegments] = useTaskValue<BirdnetSegment[]>('listen.segments',[]);
  const [atlasOnly, setAtlasOnly] = useTaskValue<boolean>('listen.atlasOnly',true);
  const [restart, setRestart] = useState(0);
  const explanation = useRef<AbortController | null>(null);
  const [useGeo, setUseGeo] = useState(false);
  const [geoMsg, setGeoMsg] = useState('');
  const [explain, setExplain] = useTaskValue<Explain | null>('listen.explanation',null);
  const [explaining, setExplaining] = useState(false);
  const workerRef = useRef<Worker | null>(null);
  const cols = useRef<Float32Array[]>(clip?.columns??[]);
  const duration = useRef(clip?.duration??0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<{ rec: MediaRecorder; stream: MediaStream; timer: number } | null>(null);

  useEffect(() => {
    const worker = new Worker(workerUrl(locale));
    workerRef.current = worker;
    const fail = (msg: string) => {
      setError(msg);
      setStatus('error');
    };
    const timeout = window.setTimeout(() => fail('timeout'), LOAD_TIMEOUT_MS);
    worker.onerror = (e) => {
      window.clearTimeout(timeout);
      fail(e.message || 'worker');
    };
    worker.onmessage = (e: MessageEvent) => {
      const d = e.data as { message: string; progress?: number; segments?: BirdnetSegment[]; pooled?: BirdnetPred[] };
      if (d.message === 'load_model' || d.message === 'warmup' || d.message === 'load_geomodel' || d.message === 'load_labels') {
        const p = d.progress ?? ({ load_model: 0, warmup: 70, load_geomodel: 90, load_labels: 95 } as Record<string, number>)[d.message] ?? 0;
        setProgress(Math.round(p));
      } else if (d.message === 'loaded') {
        window.clearTimeout(timeout);
        setProgress(100);
        setStatus((s) => (s === 'loading' ? 'ready' : s));
      } else if (d.message === 'segments' && d.segments) {
        setSegments(d.segments);
      } else if (d.message === 'pooled' && d.pooled) {
        setPooled(d.pooled);
        setStatus('done');
      }
    };
    return () => {
      window.clearTimeout(timeout);
      explanation.current?.abort();
      worker.onerror=null;
      worker.onmessage=null;
      worker.terminate();
      useJourney.setState({userTask:null});
      workerRef.current = null;
      const r = recRef.current;
      if (r) {
        r.rec.onstop=null;
        window.clearInterval(r.timer);
        r.stream.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, [locale,setPooled,setSegments,restart]);

  const localScores = useMemo(() => atlasWindowScores(pooled,segments,latin),[pooled,segments,latin]);
  const globalResults = useMemo(() => topPredictions(pooled, latin, {useGeo}), [pooled, latin, useGeo]);
  const results = useMemo(() => atlasOnly ? topPredictions(localScores,latin,{useGeo}) : globalResults, [atlasOnly,localScores,latin,globalResults,useGeo]);
  const background = useMemo(() => leadingBackground(pooled), [pooled]);
  const similar = ambiguousPair(results);
  const caution = !!background || similar || isUncertain(results);
  useEffect(()=>{
    useEvidence.setState({sound:status==='done' ? results.slice(0,3).map(r=>({id:r.atlasId,label:displayCommonName(r,locale),score:r.confidence})) : [], caution});
  },[results,locale,status,caution]);
  const marks = useMemo(
    () => (results[0] ? strongestSegments(segments, results[0].index, { k: 3, min: 0.01 }) : []),
    [segments, results],
  );

  useEffect(() => {
    if (canvasRef.current && cols.current.length) drawSpectrogram(canvasRef.current, cols.current, duration.current, marks);
  }, [marks, status, specReady]);

  const analyse = useCallback(async (input: Blob | string) => {
    const worker = workerRef.current;
    if (!worker) return;
    setError('');
    setPooled([]);
    setSegments([]);
    setExplain(null);
    setSpecReady(false);
    setClip(null);
    setSeconds(0);
    setStatus('running');
    try {
      const blob = typeof input === 'string' ? await (await fetch(input)).blob() : input;
      if(worker!==workerRef.current)return;
      const pcm = await decodeToPcm(blob);
      if(worker!==workerRef.current)return;
      duration.current = pcm.length / SAMPLE_RATE;
      setSeconds(Math.round(duration.current));
      cols.current = spectrogram(pcm);
      setClip({data:input,columns:cols.current,duration:duration.current});
      setSpecReady(true);
      worker.postMessage({ message: 'predict', pcmAudio: pcm, overlapSec: 1.5, sensitivity: 1 });
    } catch (err) {
      if(worker!==workerRef.current)return;
      setError(err instanceof Error ? err.message : String(err));
      setStatus('error');
    }
  }, [setClip,setExplain,setPooled,setSegments]);

  const [micFail, setMicFail] = useState(false);
  const busy = progress!==100 || status === 'loading' || status === 'running' || status === 'recording' || explaining;
  useEffect(()=>{
    useJourney.setState({userTask:status==='recording'?'recording':(status==='running'||explaining)?'processing':null});
    return ()=>{useJourney.setState({userTask:null})};
  },[status,explaining]);
  useEffect(()=>{
    if(!pending||progress!==100||!SAMPLES.includes(pending))return;
    const timer=window.setTimeout(()=>{
      if(useJourney.getState().pendingSample!==pending)return;
      useJourney.setState({pendingSample:null});
      void analyse('/audio/'+pending+'.mp3');
    },0);
    return ()=>clearTimeout(timer);
  },[pending,progress,analyse]);

  const run = useCallback(
    (input: Blob | string) => {
      setMicFail(false);
      void analyse(input);
    },
    [analyse],
  );

  const stopRecording = useCallback(() => {
    const r = recRef.current;
    if (!r) return;
    window.clearInterval(r.timer);
    if (r.rec.state !== 'inactive') r.rec.stop();
  }, []);

  const startRecording = useCallback(async () => {
    setMicFail(false);
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!workerRef.current){stream.getTracks().forEach(t=>t.stop());return}
      const rec = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        recRef.current = null;
        void analyse(new Blob(chunks, { type: rec.mimeType }));
      };
      let sec = 0;
      setSeconds(0);
      const timer = window.setInterval(() => {
        sec += 1;
        setSeconds(sec);
        if (sec >= MAX_SECONDS) stopRecording();
      }, 1000);
      recRef.current = { rec, stream, timer };
      rec.start();
      setStatus('recording');
    } catch (err) {
      setMicFail(true);
      setError(err instanceof Error ? err.message : String(err));
      setStatus('error');
    }
  }, [analyse, stopRecording]);

  const onFiles = (files: FileList | null) => {
    const f = files && Array.from(files).find((x) => x.type.startsWith('audio/'));
    if (f) run(f);
  };

  const toggleGeo = () => {
    setExplain(null);
    if (useGeo) {
      setUseGeo(false);
      setGeoMsg('');
      return;
    }
    if (!navigator.geolocation) {
      setGeoMsg(fmt(t.geoError, { msg: 'unsupported' }));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        workerRef.current?.postMessage({
          message: 'area-scores',
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
        setUseGeo(true);
        setGeoMsg(t.geoOn);
      },
      (err) => setGeoMsg(fmt(t.geoError, { msg: err.message })),
      { timeout: 10_000 },
    );
  };

  const cancelAnalysis = () => {
    workerRef.current?.terminate();
    workerRef.current=null;
    setUseGeo(false);setGeoMsg('');setPooled([]);setSegments([]);setClip(null);setSpecReady(false);
    setError('');setProgress(0);setStatus('loading');setRestart(n=>n+1);
  };
  const explainResults = async () => {
    const task = new AbortController();
    explanation.current = task;
    setExplaining(true);
    try {
      const res = await fetch('/api/listen/explain', {
        signal:task.signal,
        method: 'POST',
        headers: { 'content-type': 'application/json', ...modelHeaders() },
        body: JSON.stringify({
          locale,
          species: results.slice(0, 3).map((r) => ({
            name: displayCommonName(r, locale),
            la: r.scientificName,
            confidence: r.confidence,
          })),
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const data=await res.json() as Explain;
      if(!task.signal.aborted)setExplain(data);
    } catch (err) {
      if(task.signal.aborted)return;
      setExplain({ text: fmt(t.error, { msg: err instanceof Error ? err.message : String(err) }), local: false });
    } finally {
      if(explanation.current===task){explanation.current=null;setExplaining(false)}
    }
  };

  const top = results[0];
  const ref = top?.atlasId ? audio[top.atlasId] : undefined;
  const hasSpec = !pending && specReady && (status === 'done' || status === 'running');

  return (
    <div className={'identify-grid sound-grid grid grid-cols-1 lg:grid-cols-[minmax(0,390px)_1fr] gap-6 '+(hasSpec?'has-signal':'')}>
      <section className="space-y-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!busy) onFiles(e.dataTransfer.files);
          }}
          className={
            'paper-card p-6 border-2 border-dashed transition-colors ' +
            (dragging ? 'border-teal bg-teal/5' : 'border-ink/15')
          }
        >
          <p className="text-sm text-ink-soft mb-4" data-testid="listen-model">
            {progress<100 ? fmt(t.loading, { progress }) : t.ready}
          </p>
          {progress<100 && status!=='error' && (
            <div className="h-1.5 rounded-full bg-ink/10 overflow-hidden mb-4">
              <div className="h-full bg-teal transition-all" style={{ width: progress + '%' }} />
            </div>
          )}
          <input
            ref={inputRef}
            type="file"
            accept="audio/*"
            className="sr-only"
            onChange={(e) => {
              onFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => inputRef.current?.click()} disabled={busy}>
              {t.pick}
            </Button>
            {status === 'recording' ? (
              <Button variant="secondary" onClick={stopRecording}>
                {t.stop} · {fmt(t.recording, { sec: seconds, max: MAX_SECONDS })}
              </Button>
            ) : (
              <Button variant="secondary" onClick={startRecording} disabled={busy}>
                {t.record}
              </Button>
            )}
            {status === 'done' && (
              <Button variant="ghost" onClick={()=>{setClip(null);setPooled([]);setSegments([]);setExplain(null);setSpecReady(false);cols.current=[];setStatus('ready')}}>
                {t.retry}
              </Button>
            )}
          </div>
          <p className="text-xs text-ink-faint mt-3">{t.drop}</p>
        </div>

        <div className="listen-samples paper-card p-4 space-y-2">
          <p className="text-sm text-ink-soft">{t.samples}</p>
          <div className="flex flex-wrap gap-2">
            {SAMPLES.filter((id) => byId.has(id)).map((id) => (
              <Button
                key={id}
                size="sm"
                variant="ghost"
                disabled={busy}
                data-testid={'listen-sample-' + id}
                onClick={() => run('/audio/' + id + '.mp3')}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img alt="" src={byId.get(id)!.illustration??'/placeholder.svg'}/><BirdName names={byId.get(id)!.names} locale={locale}/><FieldIcon name="sound"/>
              </Button>
            ))}
          </div>
        </div>

        <div className="paper-card p-4 space-y-1">
          <fieldset className="sound-scope text-sm" disabled={explaining}>
            <legend>{zh?'比对范围':'Search scope'}</legend>
            <div className="options">
              {[true,false].map(local=><label key={String(local)}>
                <input type="radio" name="sound-scope" checked={atlasOnly===local}
                  onChange={()=>{setAtlasOnly(local);setExplain(null)}}/>
                {local?(zh?'图鉴内':'Atlas'):(zh?'全球':'Global')}
              </label>)}
            </div>
            <p className="text-xs text-ink-soft">{atlasOnly
              ? (zh?'仅比较模型覆盖的图鉴物种。取最强两个 3 秒片段的均分，短录音仅取一段。':'Atlas species covered by the model only. Mean of the strongest two 3 s windows, or one for short clips.')
              : (zh?'显示全球鸟种，按整段录音的模型综合分排序。':'All birds, ranked by model score over the whole recording.')}</p>
          </fieldset>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" disabled={busy} checked={useGeo} onChange={toggleGeo} className="accent-teal" />
            {t.useGeo}
          </label>
          {geoMsg && <p className="text-xs text-ink-faint">{geoMsg}</p>}
          <p className="text-xs text-ink-faint">{t.privacy}</p>
        </div>
      </section>

      <section className="listen-work space-y-4 min-w-0" aria-live="polite">
        {(!hasSpec && (status==='ready'||status==='loading'||pending))&&<div className="listen-rest" data-example={pending ?? undefined}>
          <FieldIcon name="sound" size={34}/>
          <h2 className="hand">{zh?'从一声鸟鸣开始':'Start with a bird call'}</h2>
          <p>{pending?(zh?'正在准备首页的完整示例录音…':'Preparing the full sample…'):(zh?'选择一段录音，或试试图鉴里的真实鸟鸣。':'Choose a file, record a call or try a sample.')}</p>
          <p>BirdNET · {zh?'本地声学识别':'Local acoustic analysis'}</p>
        </div>}
        {status === 'running' && (
          <div className="paper-card p-4 text-sm text-ink-soft" data-testid="listen-running">
            <Button variant="ghost" size="sm" onClick={cancelAnalysis}>{zh?'取消':'Cancel'}</Button>
            {seconds?fmt(t.running, { sec: seconds }):(zh?'正在解码录音…':'Decoding audio…')}
          </div>
        )}
        {status === 'error' && (
          <div className="paper-card p-4 text-sm text-vermilion">
            {fmt(micFail ? t.micError : t.error, { msg: error })}
            <Button size="sm" variant="ghost" onClick={cancelAnalysis}>{zh?'重新准备':'Retry'}</Button>
          </div>
        )}
        {hasSpec && (
          <div className="paper-card p-4 signal-panel">
            <h2 className="text-sm font-medium mb-2">{t.spectrogram} <small>{zh?'分析范围':'Analysed'} 0 – {seconds} s</small></h2>
            <canvas ref={canvasRef} className="w-full h-40 rounded-md" style={{ imageRendering: 'pixelated' }} />
            {marks.length > 0 && <p className="text-xs text-ink-faint mt-2">{t.highlight}</p>}
            {clip&&<ClipReview clip={clip} locale={locale} marks={marks}/>}
            {clip&&typeof clip.data==='string'&&Object.values(audio).filter(a=>a.src===clip.data).map(a=><a key={a.src} href={a.source} target="_blank" rel="noopener noreferrer" className="text-xs text-ink-faint">{a.author} · {a.license} ↗</a>)}
          </div>
        )}
        {!pending && status==='done' && background && <div className="sound-caution p-4 text-sm" data-testid="background-label">
          <strong>{zh?'环境声线索':'Non-bird signal'} · {displayCommonName(background,locale)} {Math.round(background.confidence*100)}%</strong>
          <p>{background.scientificName.startsWith('Human')
            ? (zh?'人声样信号最强。朗读或鹦鹉拟声都可能触发，不能据此确定鸟种。请换一段自然鸣声。':'Speech-like sounds dominate. Speech and parrot mimicry can both trigger this label. Try a natural call.')
            : (zh?'环境声比鸟声突出，请移近声源再录；不要据此确定鸟种。':'Background sound dominates. Try a clearer recording before identifying a bird.')}</p>
        </div>}
        {!pending && status==='done' && atlasOnly && globalResults[0] && !globalResults[0].atlasId && !background &&
          <p className="paper-card p-3 text-sm">{zh?'全球首选不在图鉴中：':'Global lead outside the atlas: '}{displayCommonName(globalResults[0],locale)} · {Math.round(globalResults[0].confidence*100)}%
          <Button size="sm" variant="ghost" disabled={explaining} onClick={()=>{setAtlasOnly(false);setExplain(null)}}>{zh?'查看全球候选':'Show global'}</Button></p>}
        {status === 'done' && results.length === 0 && (
          <div className="paper-card p-4 text-sm text-ink-soft">{t.empty}</div>
        )}
        {!pending&&status === 'done' && results.length > 0 && (
          <div className="paper-card p-4 space-y-3">
            <h2 className="text-sm font-medium">{t.result}</h2>
            <p className="text-xs text-ink-faint">{atlasOnly?(zh?'图鉴内 · 片段分':'Atlas · Window scores'):(zh?'全球 · 整段分':'Global · Pooled scores')} · {zh?'不是正确率，分数无需相加。':'Not accuracy estimates; scores do not add up.'}</p>
            {similar && <p className="sound-caution p-3 text-sm">{[results[0].atlasId,results[1].atlasId].includes('passer-montanus') && [results[0].atlasId,results[1].atlasId].includes('passer-domesticus')
              ? (zh?'麻雀与家麻雀的声音接近。请对照照片：麻雀白颊上有明显黑斑，家麻雀没有这块黑斑。':'Check the cheek: a Eurasian Tree Sparrow has a black spot on its white cheek; a House Sparrow lacks it.')
              : (zh?'前两名是近似的同属候选，请复听并核对照片。':'Two closely ranked candidates share a genus. Replay and compare a photo.')}</p>}
            {isUncertain(results) && <p className="text-xs text-ochre">{t.uncertain}</p>}
            <ol className="space-y-2" data-testid="listen-results">
              {results.map((r, i) => {
                const entry = r.atlasId ? byId.get(r.atlasId) : undefined;
                return (
                  <li key={r.index} className="flex items-center gap-3">
                    <span className="w-6 text-center text-ink-faint text-sm">{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      {entry ? (
                        <><SpeciesCard carry species={entry} locale={locale} layout="compact" />
                          {usesModelSynonym(r, entry) && (
                            <small className="text-ink-soft">
                              {zh ? '模型异名' : 'Model synonym'} · <i lang="la">{r.scientificName}</i>
                              {' → '}<BirdName names={entry.names} locale={locale} />
                            </small>
                          )}
                          <div className="match-links"><Link href={'/'+locale+'/species/'+entry.id} className="field-link">{m.common.viewDetail} →</Link><MapLink entry={entry} locale={locale}/></div></>
                      ) : (
                        <div className="px-3 py-2">
                          <div className="text-sm font-medium">{displayCommonName(r, locale)}</div>
                          <div className="text-xs text-ink-faint">
                            <i lang="la">{r.scientificName}</i>
                            <span className="ml-2 rounded bg-ink/5 px-1.5 py-0.5">{t.notInAtlas}</span>
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="w-20 text-right">
                      <div className="text-sm tabular-nums">{Math.round(r.confidence * 100)}%</div>
                      <div className="h-1 rounded-full bg-ink/10 overflow-hidden mt-1">
                        <div className="h-full bg-teal" style={{ width: Math.round(r.confidence * 100) + '%' }} />
                      </div>
                      <div className="text-[10px] text-ink-faint">{t.confidence}</div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
        {!pending&&status === 'done' && ref && (
          <div className="paper-card p-4">
            <h2 className="text-sm font-medium mb-2">{t.reference}</h2>
            <BirdCallPlayer
              src={ref.src}
              source={ref.source}
              credit={audioCredit(sp.audioCredit, ref, locale)}
              labels={{ play: sp.audioPlay, pause: sp.audioPause, title: sp.audio }}
            />
          </div>
        )}
        {!pending&&status === 'done' && results.length > 0 && (
          <div className="space-y-3">
            <Evidence locale={locale} from="sound" byId={byId}/>
            <Button variant="secondary" onClick={explainResults} disabled={explaining}>
              {explaining ? t.explaining : t.explain}
            </Button>
            {explaining && <Button size="sm" variant="ghost" onClick={()=>explanation.current?.abort()}>{zh?'取消':'Cancel'}</Button>}
            {explain && (
              <div className="paper-card p-4">
                <h2 className="text-sm font-medium mb-2">{t.explainTitle}</h2>
                <p className="text-sm whitespace-pre-line leading-relaxed">
                  {explain.local ? t.explainLocal + '\n' : ''}
                  {explain.text}
                </p>
              </div>
            )}
          </div>
        )}
        <p className="text-xs text-ink-faint">{t.credit}</p>
      </section>
    </div>
  );
}

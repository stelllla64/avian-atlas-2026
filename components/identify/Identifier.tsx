'use client';
import {Evidence,useEvidence} from './Evidence';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IndexEntry, Locale } from '@/lib/data/schema';
import { messagesFor } from '@/lib/i18n/messages';
import { fmt } from '@/lib/i18n/dictionary';
import { fitSize, isLowConfidence, type IdentifyResponse } from '@/lib/data/identify';
import { SpeciesCard } from '@/components/ui/SpeciesCard';
import { Button } from '@/components/ui/Button';
import { birdNameText } from '@/lib/i18n/birdName';
import { SAMPLE_PHOTOS } from '@/lib/data/samplePhotos';
import { modelHeaders, useSettingsStore, isComplete } from '@/stores/settingsStore';
import { useJourney } from '@/stores/journeyStore';
import { MapLink,useTaskValue } from '@/components/layout/Journey';
import { FieldIcon } from '@/components/ui/FieldIcon';
import Link from 'next/link';

/** 用 canvas 重绘图片：去除 EXIF（含定位）等元数据，并把长边压到 768 px */
async function sanitizeImage(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const { width, height } = fitSize(bitmap.width, bitmap.height, 768);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/jpeg', 0.9),
  );
}

type Status = 'idle' | 'preview' | 'running' | 'done' | 'error';


/** 把处理后的照片发给服务器，由识图模型识别 */
async function identifyOnServer(image: Blob,signal:AbortSignal): Promise<IdentifyResponse> {
  const form = new FormData();
  form.append('image', image, 'photo.jpg');
  const res = await fetch('/api/identify', { method: 'POST', signal, body: form, headers: modelHeaders() });
  if (res.status === 429) throw new Error('rate limited');
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? 'HTTP ' + res.status);
  }
  return (await res.json()) as IdentifyResponse;
}

export function Identifier({ species, locale }: { species: IndexEntry[]; locale: Locale }) {
  const t = messagesFor(locale).identify;
  const byId = useMemo(() => new Map(species.map((s) => [s.id, s])), [species]);
  const zh=locale==='zh';
  const [photo,savePhoto]=useTaskValue<Blob|null>('photo.safe',null);
  const [answer,setAnswer]=useTaskValue<IdentifyResponse|null>('photo.result',null);
  useEffect(()=>{
    useEvidence.setState({photo:answer?.isBird ? answer.results.slice(0,3).map(r=>({...r,label:r.id})) : []});
  },[answer]);
  const [status,setStatus]=useState<Status>(answer?'done':photo?'preview':'idle');
  const [preview,setPreview]=useState<string|null>(null);
  const [error,setError]=useState('');
  const [dragging,setDragging]=useState(false);
  const inputRef=useRef<HTMLInputElement>(null);
  const flight=useRef<AbortController|null>(null);
  const [server,setServer]=useState<boolean|null>(null);
  const settings=useSettingsStore();
  const available=!settings.localOnly&&((settings.enabled&&isComplete(settings))||!!server);
  useEffect(()=>{
    const ctrl=new AbortController();
    fetch('/api/settings/status',{signal:ctrl.signal}).then(r=>r.json()).then(s=>setServer(Boolean(s.vision))).catch(()=>{if(!ctrl.signal.aborted)setServer(false)});
    return ()=>{ctrl.abort();flight.current?.abort()};
  },[]);
  useEffect(()=>{
    if(!photo)return;
    const url=URL.createObjectURL(photo);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 浏览器资源随页面显隐分配、释放
    setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[photo]);
  useEffect(()=>{
    if(status!=='running')return;
    useJourney.setState({userTask:'processing'});
    return ()=>{useJourney.setState({userTask:null})};
  },[status]);
  const run=useCallback(async (input:Blob|string)=>{
    flight.current?.abort();
    const task=new AbortController();flight.current=task;
    setAnswer(null);savePhoto(null);setPreview(null);setError('');
    try{
      const raw=typeof input==='string'?await (await fetch(input,{signal:task.signal})).blob():input;
      const image=await sanitizeImage(raw);
      if(task.signal.aborted)return;
      savePhoto(image);setStatus('preview');
    }catch{if(!task.signal.aborted){setError(zh?'无法读取图片，请换一张。':'Could not open this image.');setStatus('error')}}
  },[savePhoto,setAnswer,zh]);
  const submit=async()=>{
    if(!photo||!available||status==='running')return;
    const task=new AbortController();flight.current=task;
    setStatus('running');
    try{
      const result=await identifyOnServer(photo,task.signal);
      if(!task.signal.aborted){setAnswer(result);setStatus('done')}
    }catch(err){
      if(task.signal.aborted){if(flight.current===task)setStatus('preview');return;}
      const msg=err instanceof Error?err.message:String(err);
      setError(msg==='not configured'?t.unavailable:msg==='rate limited'?t.rateLimited:msg);
      setStatus('error');
    }
  };

  const onFiles = (files: FileList | null) => {
    const f = files?.[0];
    if (f && f.type.startsWith('image/')) void run(f);
  };

  const busy = status === 'running';
  const results = answer?.results ?? [];
  const reset = () => {
    flight.current?.abort();flight.current=null;savePhoto(null);
    setStatus('idle');
    setAnswer(null);
    setError('');
    setPreview(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div className="identify-grid grid grid-cols-1 lg:grid-cols-[minmax(0,420px)_1fr] gap-6">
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
            'paper-card p-5 flex flex-col items-center justify-center gap-3 text-center min-h-64 border-2 border-dashed transition ' +
            (dragging ? 'border-teal bg-paper-deep' : 'border-line')
          }
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt={t.preview} className="max-h-72 w-auto rounded-md object-contain" />
          ) : (
            <span className="hand text-2xl text-ink-faint" aria-hidden>
              <FieldIcon name="camera" size={39}/>
            </span>
          )}
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="sr-only"
            id="identify-file"
            onChange={(e) => onFiles(e.target.files)}
            disabled={busy}
          />
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button size="sm" onClick={() => inputRef.current?.click()} disabled={busy}>
              {status === 'done' || status === 'error' ? t.retry : t.pick}
            </Button>
            {photo&&status!=='done'&&<Button onClick={submit} disabled={busy||!available} data-testid="photo-confirm">{zh?'开始识别':'Identify photo'}</Button>}
            {photo&&!busy && (
              <Button size="sm" variant="ghost" aria-label={zh?'清除照片':'Clear photo'} onClick={reset}>
                ×
              </Button>
            )}
          </div>
          <p className="text-sm text-ink-faint">{t.drop}</p>
        </div>
        {!preview && (
          <div className="space-y-2">
            <p className="text-sm text-ink-soft">{t.sample}</p>
            <div className="grid grid-cols-4 gap-2">
              {SAMPLE_PHOTOS.map((p) => {
                const sp = byId.get(p.id);
                const name = sp ? birdNameText(sp.names, locale) : p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void run(p.src)}
                    title={name + ' · ' + p.author + ' · ' + p.license}
                    className="group relative aspect-square overflow-hidden rounded-md border border-line focus-ring disabled:opacity-50"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.src} alt={name} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-ink-faint leading-relaxed">
              {t.sampleCredit}
              {SAMPLE_PHOTOS.map((p, i) => (
                <span key={p.id}>
                  {i > 0 && '；'}
                  <a href={p.source} target="_blank" rel="noopener noreferrer" className="hover:text-teal">
                    {p.author} ({p.license})
                  </a>
                </span>
              ))}
            </p>
          </div>
        )}
        <p className="text-xs text-ink-faint leading-relaxed">{zh?'预览仅在本机进行。点击「开始识别」后，照片将去掉定位信息并压缩，发送至已配置的识图服务。':'Preview stays on this device. Only when confirmed will a compressed photo without EXIF data be sent to your configured vision service.'}</p>
      </section>

      <section aria-live="polite" className="space-y-4 min-w-0">
        {!busy&&!answer&&<div className="photo-intro">
          <p className="field-kicker">{zh?'拍照识鸟':'PHOTO ID'}</p>
          <h2 className="hand">{photo?(zh?'确认这张照片':'Review this photo'):(zh?'从一张照片出发':'Start with a photo')}</h2>
          <p>{!available && server!==null?(settings.localOnly?(zh?'当前为本地模式，照片不会发送。':'Local mode: your photo stays here.'):t.unavailable):(zh?'确认照片后再识别，结果可直接查看图鉴或地图。':'Confirm to identify and open a species or its map.')}</p>
          <div className="flex flex-wrap gap-4">
            {!available&&<Link className="field-link" href={'/'+locale+'/settings'}>{zh?'检查设置':'Check settings'} →</Link>}
            <Link className="field-link" href={'/'+locale+'/atlas'}>{zh?'查本地图鉴':'Open atlas'} →</Link>
            <Link className="field-link" href={'/'+locale+'/listen'}>{zh?'改用听音':'Use sound'} →</Link>
          </div>
        </div>}
        {status === 'running' && (
          <div className="paper-card p-5 text-sm" data-testid="identify-running">
            {fmt(t.running, { count: species.length })}
          </div>
        )}
        {status === 'error' && (
          <div className="paper-card p-5 text-sm text-vermilion">{fmt(t.error, { msg: error })}</div>
        )}
        {status === 'done' && answer && !answer.isBird && (
          <p role="note" data-testid="not-bird" className="paper-card p-4 text-sm border-l-4 border-ochre">
            {t.notBird}
          </p>
        )}
        {status === 'done' && answer?.isBird && answer.guess && (
          <p className="text-sm" data-testid="identify-guess">
            {fmt(t.guess, { guess: answer.guess })}
          </p>
        )}
        {status === 'done' && answer?.isBird && results.length === 0 && (
          <p role="note" className="paper-card p-4 text-sm border-l-4 border-ochre">
            {t.lowConfidence}
          </p>
        )}
        {status === 'done' && results.length > 0 && <Evidence locale={locale} from="photo" byId={byId}/>}
        {status === 'done' && results.length > 0 && (
          <div className="space-y-3">
            <h2 className="hand text-2xl">{t.result}</h2>
            {isLowConfidence(results) && (
              <p role="note" data-testid="low-confidence" className="paper-card p-4 text-sm border-l-4 border-ochre">
                {t.lowConfidence}
              </p>
            )}
            <ol data-testid="identify-results" className="space-y-3">
              {results.map((r, i) => {
                const entry = byId.get(r.id);
                if (!entry) return null;
                const pct = Math.round(r.score * 1000) / 10;
                return (
                  <li key={r.id} className="flex items-center gap-3">
                    <span className="hand text-xl w-6 text-ink-faint">{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <SpeciesCard carry species={entry} locale={locale} layout="compact" active={i === 0} />
                      <div className="match-links"><Link href={'/'+locale+'/species/'+entry.id} className="field-link">{messagesFor(locale).common.viewDetail} →</Link><MapLink locale={locale} entry={entry}/></div>
                    </div>
                    <div className="w-24 text-right">
                      <div className="text-xs text-ink-faint">{t.confidence}</div>
                      <div className="font-medium tabular-nums">{pct}%</div>
                      <div className="h-1 mt-1 rounded-full bg-paper-deep overflow-hidden">
                        <div className="h-full bg-ochre" style={{ width: Math.min(100, pct) + '%' }} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
        <p className="text-xs text-ink-faint leading-relaxed">{t.note}</p>
      </section>
    </div>
  );
}

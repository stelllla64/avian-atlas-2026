'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { closeAsk } from './AskButton';
import { focusBird,matchFilters,snapshot,undoMap,useJourney } from '@/stores/journeyStore';
import { MapLink,useTaskValue } from '@/components/layout/Journey';
import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { IndexEntry, Locale } from '@/lib/data/schema';
import type { ChatAction } from '@/lib/data/search';
import { readEvents, type ChatFinal, type ChatStep } from '@/lib/ai/events';
import { messagesFor } from '@/lib/i18n/messages';
import { birdNameText } from '@/lib/i18n/birdName';
import { BirdName } from '@/components/bird/BirdName';
import { SpeciesCard } from '@/components/ui/SpeciesCard';
import { Button, BUTTON_BASE, BUTTON_SIZES, BUTTON_VARIANTS } from '@/components/ui/Button';
import { useAssistantStore, type AssistantMessage } from '@/stores/assistantStore';
import { useMapStore } from '@/stores/mapStore';
import { useFilterStore } from '@/stores/filterStore';
import { isComplete, modelHeaders, useSettingsStore } from '@/stores/settingsStore';
import { Citations } from './Citations';
import { RichText } from './RichText';
import { StepTrail } from './StepTrail';

/** 能力卡片的小图标 */
function CapIcon({ name }: { name: string }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
      {name === 'range' && (
        <>
          <circle cx="12" cy="12" r="8.5" {...common} />
          <path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5s1.2-6.1 3.8-8.5z" {...common} />
        </>
      )}
      {name === 'route' && (
        <>
          <path d="M4 18c3-1 4-5 7-6s5 1 9-6" {...common} strokeDasharray="2.5 2.5" />
          <circle cx="4" cy="18" r="1.8" fill="currentColor" />
          <path d="M17 6h3v3" {...common} />
        </>
      )}
      {name === 'compare' && (
        <>
          <rect x="3.5" y="5" width="7" height="14" rx="1.5" {...common} />
          <rect x="13.5" y="5" width="7" height="14" rx="1.5" {...common} />
          <path d="M6 9h2M6 12h2M16 9h2M16 12h2" {...common} />
        </>
      )}
      {name === 'filter' && <path d="M4 5h16l-6 7.5V18l-4 1.5v-7z" {...common} />}
    </svg>
  );
}

const MAP_ACTIONS = new Set<ChatAction['name']>(['highlightSpecies', 'flyTo', 'playMigration', 'setFilter', 'switchView']);

/** 动作徽标里要显示的物种 id */
function actionSpeciesIds(a: ChatAction): string[] {
  switch (a.name) {
    case 'highlightSpecies':
    case 'playMigration':
    case 'openSpecies':
      return [a.args.id];
    case 'compareSpecies':
      return a.args.ids;
    default:
      return [];
  }
}

/** 把回答写入地图与筛选状态；跳转到图鉴页后即可看到效果 */
function applyActions(actions: ChatAction[]) {
  const map = useMapStore.getState();
  for (const a of actions) {
    switch (a.name) {
      case 'highlightSpecies':
        map.highlightSpecies(a.args.id);
        break;
      case 'flyTo':
        map.flyTo(a.args.lat, a.args.lng, a.args.zoom);
        break;
      case 'playMigration':
        map.highlightSpecies(a.args.id);
        map.startMigration(a.args.id);
        break;
      case 'switchView':
        map.switchView(a.args.view);
        break;
      case 'setFilter': {
        const f = useFilterStore.getState();
        f.reset();
        f.setFilters({
          iucn: a.args.iucn ?? [],
          realms: a.args.realms ?? [],
          families: a.args.families ?? [],
          migratory: a.args.migratory ?? null,
          keyword: a.args.keyword ?? '',
        });
        break;
      }
      default:
        break;
    }
  }
}

/** 同一步骤的后续事件覆盖前一次 */
function upsertStep(steps: ChatStep[], step: ChatStep): ChatStep[] {
  const i = steps.findIndex((x) => x.id === step.id);
  if (i < 0) return [...steps, step];
  const next = [...steps];
  next[i] = step;
  return next;
}

function AnswerBody({
  msg,
  byId,
  locale,
  onUndo,
}: {
  msg: AssistantMessage;
  byId: Map<string, IndexEntry>;
  locale: Locale;
  onUndo?: () => void;
  
}) {
  const t = messagesFor(locale).chat;
  const atlas=usePathname().endsWith('/atlas');
  const chart=msg.observations;
  const [cite, setCite] = useState<{ n: number; tick: number } | null>(null);
  const list = (msg.speciesIds ?? []).map((i) => byId.get(i)).filter((e): e is IndexEntry => Boolean(e));
  const citations = msg.citations ?? [];
  const steps = msg.steps ?? [];
  const actions = msg.actions ?? [];
  const compare = actions.find((a) => a.name === 'compareSpecies');
  const hasMap = actions.some((a) => MAP_ACTIONS.has(a.name));
  const linkCls = BUTTON_BASE + ' ' + BUTTON_VARIANTS.primary + ' ' + BUTTON_SIZES.sm;
  const ghostCls = BUTTON_BASE + ' ' + BUTTON_VARIANTS.ghost + ' ' + BUTTON_SIZES.sm;
  const open = actions.find((a) => a.name === 'openSpecies');
  const openEntry = open ? byId.get(open.args.id) : undefined;
  const takeToMap=(event:React.MouseEvent<HTMLAnchorElement>,month?:number)=>{
    if(event.metaKey||event.ctrlKey||event.shiftKey)return;
    if(atlas)event.preventDefault();
    const before=snapshot();
    const entry=chart?byId.get(chart.id):null;
    if(entry&&month){
      focusBird(entry,month);
    }else{
      useMapStore.getState().stopMigration();
      applyActions(actions);
      const target=byId.get(useMapStore.getState().highlightedSpeciesId??'');
      if(target)matchFilters(target);
    }
    useJourney.setState({undo:{before,id:msg.id},lastAnswer:msg.id,atlasList:false,restoreMap:null,
      panelBird:entry??byId.get(useMapStore.getState().highlightedSpeciesId??'')??null});
    if(atlas)closeAsk();
  };
  const lines = msg.content.split('\n');
  const waiting = Boolean(msg.streaming) && !msg.content;
  const citeMax = citations.reduce((m, c) => Math.max(m, c.n), 0);

  return (
    <div className="space-y-3">
      {waiting ? (
        <p className="text-sm text-ink-faint animate-pulse">{t.thinking}</p>
      ) : (
        <div className={'text-[15px] leading-relaxed space-y-1 break-words' + (msg.error ? ' text-vermilion' : '')} data-testid="answer-text">
          {lines.map((l, i) => (
            <p key={i}>
              <RichText
                text={l}
                entries={list}
                locale={locale}
                citeCount={citeMax}
                onCite={(n) => setCite((prev) => ({ n, tick: (prev?.tick ?? 0) + 1 }))}
              />
              {msg.streaming && i === lines.length - 1 && <span aria-hidden className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 bg-teal animate-pulse" />}
            </p>
          ))}
        </div>
      )}
      <StepTrail steps={steps} active={Boolean(msg.streaming)} locale={locale} retrieval={msg.retrieval} />
      {!msg.streaming && citations.length > 0 && <Citations items={citations} byId={byId} locale={locale} active={cite} messageId={msg.id} />}
      {chart&&<div className="call-comparison" data-testid="record-comparison">
        {chart.months.map((month,i)=><div key={month}>
          <div className="comparison-track"><strong>{messagesFor(locale).common.months[month-1]}</strong>
            <span><i style={{width:(100*chart.counts[i]/Math.max(1,...chart.counts))+'%'}}/></span>
            <b>{chart.counts[i].toLocaleString('en-US')}</b>
          </div>
          {chart.canMap&&<Link href={'/'+locale+'/atlas'} onClick={e=>takeToMap(e,month)} data-testid={'answer-month-'+month} className="field-link">{locale==='zh'?'查看'+month+'月分布':'Show '+messagesFor(locale).common.months[month-1]} →</Link>}
        </div>)}
        <a href={'https://www.gbif.org/species/'+chart.gbifKey} target="_blank" rel="noopener noreferrer">GBIF · {locale==='zh'?'图鉴收录的观测记录':'Atlas observation records'} ↗</a>
      </div>}
      {!msg.streaming && list.length > 0 && (
        <div className={compare ? 'grid gap-3 sm:grid-cols-2' : 'grid gap-2'}>
          {list.map((e) => (
            <div key={e.id}><SpeciesCard species={e} locale={locale} layout={compare ? 'grid' : 'compact'} />{compare&&<MapLink locale={locale} entry={e}/>}</div>
          ))}
        </div>
      )}
      {!msg.streaming && (actions.length > 0 || msg.mode) && !msg.error && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-faint">
          {actions.length > 0 && <span>{locale==='zh'?'可用操作':'Available actions'}：</span>}
          {actions.map((a, i) => {
            const named = actionSpeciesIds(a)
              .map((id) => byId.get(id))
              .filter((e): e is IndexEntry => Boolean(e));
            return (
              <span key={i} className="px-2 py-0.5 rounded-full border border-line bg-paper-light">
                {t.tool[a.name]}
                {named.length > 0 && '：'}
                {named.map((e, j) => (
                  <Fragment key={e.id}>
                    {j > 0 && '、'}
                    <BirdName names={e.names} locale={locale} />
                  </Fragment>
                ))}
              </span>
            );
          })}
          <span className="ml-auto flex flex-wrap gap-1.5">
            {msg.mode && (
              <span className="px-2 py-0.5 rounded-full bg-paper-deep" data-testid="answer-mode">
                {msg.mode === 'llm' ? t.llmMode + (msg.model ? ' · ' + msg.model : '') : t.localMode}
              </span>
            )}
          </span>
        </div>
      )}
      {!msg.streaming && list.length > 0 && (
        <p className="text-xs text-ink-faint">
          {t.sources}：
          {list.map((e, i) => (
            <Fragment key={e.id}>
              {i > 0 && ' · '}
              <Link href={'/' + locale + '/species/' + e.id} className="underline underline-offset-2 hover:text-teal">
                {birdNameText(e.names, locale)}
              </Link>
            </Fragment>
          ))}
        </p>
      )}
      {!msg.streaming && (hasMap || chart?.canMap || openEntry || onUndo) && (
        <div className="flex flex-wrap gap-2">
          {(hasMap || chart?.canMap) && (
            <p className="w-full text-xs text-ink-soft">
              {onUndo
                ? locale === 'zh' ? '已应用到地图，可撤销本次切换。' : 'Applied to the map. You can undo this change.'
                : locale === 'zh' ? '点击后才会更改地图，可撤销。' : 'Click to apply a reversible change to the map.'}
            </p>
          )}
          {hasMap && (
            <Link href={'/' + locale + '/atlas'} onClick={e=>takeToMap(e)} className={linkCls}>
              {t.openMap} →
            </Link>
          )}
          {openEntry && (
            <Link href={'/' + locale + '/species/' + openEntry.id} className={hasMap ? ghostCls : linkCls}>
              {t.openSpecies} →
            </Link>
          )}
          {onUndo && (
            <button type="button" onClick={onUndo} className={ghostCls}>
              {'↶ ' + t.undo}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function ChatPanel({ species, locale,embedded=false }: { species: IndexEntry[]; locale: Locale;embedded?:boolean }) {
  const t = messagesFor(locale).chat;
  const byId = useMemo(() => new Map(species.map((s) => [s.id, s])), [species]);
  // 起手推荐的鸟：固定挑选有插画的精选物种，保证服务端与浏览器渲染一致
  const starters = useMemo(
    () => species.filter((s) => s.featured && s.illustration).sort((a, b) => a.id.localeCompare(b.id)).filter((_, i) => i % 3 === 0).slice(0, 4),
    [species],
  );
  const messages = useAssistantStore((s) => s.messages);
  const loading = useAssistantStore((s) => s.loading);
  const addMessage = useAssistantStore((s) => s.addMessage);
  const updateMessage = useAssistantStore((s) => s.updateMessage);
  const setLoading = useAssistantStore((s) => s.setLoading);
  const clearMessages = useAssistantStore((s) => s.clearMessages);
  const [draft,setDraft]=useTaskValue('chat.draft','');
  const panelDraft=useJourney(s=>s.draft);
  const input=embedded?panelDraft:draft;
  const setInput=(value:string)=>embedded?useJourney.setState({draft:value}):setDraft(value);
  const undo=useJourney(s=>s.undo);
  const endRef = useRef<HTMLDivElement>(null);
  // 抽屉新打开时以当前图鉴对象为准，不让上一次对话覆盖这次选择。
  const firstInPanel = useRef(true);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  // 模型设置保存在浏览器里，等页面在浏览器中接管后再读取，避免与服务器渲染的内容不一致
  const hydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const settings = useSettingsStore();
  const modelNow = !hydrated
    ? t.modelSite
    : settings.localOnly
      ? t.modelLocal
      : settings.enabled && isComplete(settings)
        ? t.modelMine + ' · ' + settings.model
        : t.modelSite;
  const tail = messages.at(-1);
  const tailSize = (tail?.content.length ?? 0) + (tail?.steps?.length ?? 0);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length, loading, tailSize]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const send = async (raw: string) => {
    const question = raw.trim();
    if (!question || loading) return;
    setInput('');
    const selected = embedded && firstInPanel.current ? useJourney.getState().panelBird : null;
    const map = useMapStore.getState();
    const focus = selected ? { id: selected.id, month: map.highlightedSpeciesId === selected.id ? map.currentMonth : 0 } : undefined;
    const history = useAssistantStore
      .getState()
      .messages.filter((m) => !m.error && m.content)
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
    const userId = addMessage({ role: 'user', content: question });
    const id = addMessage({ role: 'assistant', content: '', streaming: true, steps: [] });
    setLoading(true);
    const settings = useSettingsStore.getState();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const timeout = window.setTimeout(() => ctrl.abort('timeout'), 100_000);
    const restoreDraft = () => {
      if (ctrl !== abortRef.current) return;
      const current = embedded ? useJourney.getState().draft : inputRef.current?.value;
      if (!current) setInput(question);
    };
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept-Language': locale, ...modelHeaders(settings) },
        body: JSON.stringify({
          locale,
          focus,
          mode: settings.localOnly ? 'local' : 'auto',
          messages: [...history, { role: 'user', content: question.slice(0, 2000) }],
        }),
        signal: ctrl.signal,
      });
      if (res.status === 429) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        restoreDraft();
        updateMessage(userId, { error: true });
        updateMessage(id, { content: body?.message ?? t.rateLimited, error: true, streaming: false });
        return;
      }
      if (!res.ok || !res.body) throw new Error(String(res.status));
      let final: ChatFinal | null = null;
      for await (const ev of readEvents(res.body)) {
        ctrl.signal.throwIfAborted();
        if (ev.t === 'meta') updateMessage(id, { mode: ev.mode, model: ev.model });
        else if (ev.t === 'step') updateMessage(id, (m) => ({ steps: upsertStep(m.steps ?? [], ev.step) }));
        else if (ev.t === 'delta') updateMessage(id, (m) => ({ content: m.content + ev.text }));
        else if (ev.t === 'reset') updateMessage(id, ev.all ? { content: '', steps: [] } : { content: '' });
        else if (ev.t === 'final') final = ev.answer;
        else if (ev.t === 'error') throw new Error(ev.message);
      }
      ctrl.signal.throwIfAborted();
      if (!final) throw new Error('no answer');
      firstInPanel.current = false;
      if (final.fallback === 'unavailable' || final.steps.some((s) => s.status === 'error')) restoreDraft();
      // 先展示建议，只有用户点击地图按钮时才更改视图。
      updateMessage(id, {
        content: final.content,
        speciesIds: final.speciesIds,
        actions: final.actions,
        citations: final.citations,
        steps: final.steps,
        mode: final.mode,
        model: final.model,
        retrieval: final.retrieval,
        observations: final.observations,
        streaming: false,
      });

    } catch {
      if (ctrl !== abortRef.current) return;
      restoreDraft();
      updateMessage(userId, { error: true });
      const timeoutText = locale === 'zh' ? '请求超时，请重试。' : 'Request timed out. Please retry.';
      const content = ctrl.signal.reason === 'timeout' ? timeoutText : ctrl.signal.aborted ? t.stopped : t.error;
      updateMessage(id, { content, error: true, streaming: false, steps: [] });
    } finally {
      window.clearTimeout(timeout);
      if (abortRef.current === ctrl) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  };

  return (
    <div className={'chat-layout grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_260px] items-start '+(embedded?'chat-embedded':'')}>
      <section className="paper-card min-w-0 p-4 sm:p-5 flex flex-col min-h-[28rem]">
        <div className="flex-1 space-y-4 overflow-y-auto overflow-x-hidden max-h-[65vh] pr-1" aria-live="polite">
          <div className="flex gap-3">
            <span className="hand text-xl text-teal shrink-0" aria-hidden>
              ✎
            </span>
            <p className="text-[15px] leading-relaxed text-ink-soft">{t.welcome}</p>
          </div>
          {messages.length === 0 && !embedded && (
            <div className="space-y-5 pl-8">
              <div>
                <h2 className="text-sm font-medium text-ink mb-2">{t.capTitle}</h2>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {t.caps.map((c) => (
                    <button
                      key={c.title}
                      type="button"
                      disabled={loading}
                      onClick={() => void send(c.q)}
                      className="group flex gap-3 rounded-xl border border-line bg-paper-light/80 p-3 text-left transition hover:-translate-y-0.5 hover:border-teal/60 hover:shadow-[0_8px_24px_-14px_rgba(47,111,107,0.6)] focus-ring disabled:opacity-50"
                    >
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-teal/10 text-teal transition group-hover:bg-teal group-hover:text-paper-light">
                        <CapIcon name={c.icon} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-ink">{c.title}</span>
                        <span className="block text-xs text-ink-faint leading-relaxed">{c.desc}</span>
                        <span className="mt-1 block text-xs text-teal">“{c.q}” →</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              {starters.length > 0 && (
                <div>
                  <h2 className="text-sm font-medium text-ink mb-2">{t.birdsTitle}</h2>
                  <div className="flex flex-wrap gap-2">
                    {starters.map((s) => {
                      return (
                        <button
                          key={s.id}
                          type="button"
                          disabled={loading}
                          onClick={() => void send(t.askAbout.replace('{name}', birdNameText(s.names, locale)))}
                          className="flex items-center gap-2 rounded-full border border-line bg-paper-light py-1 pl-1 pr-3 text-sm transition hover:border-teal/60 hover:text-teal focus-ring disabled:opacity-50"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={s.illustration ?? ''} alt="" className="h-7 w-7 rounded-full bg-paper-deep object-cover" />
                          <BirdName names={s.names} locale={locale} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
          {messages.map((m) =>
            m.role === 'user' ? (
              <div key={m.id} className="flex items-center gap-2 justify-end">
                <button className="text-xs text-teal shrink-0 focus-ring" type="button" disabled={loading} onClick={() => setInput(m.content)}>
                  {locale === 'zh' ? '再编辑' : 'Edit'}
                </button>
                <p className="min-w-0 break-words max-w-[85%] rounded-xl rounded-br-sm bg-teal text-paper-light px-4 py-2 text-[15px] whitespace-pre-wrap">{m.content}</p>
              </div>
            ) : (
              <div key={m.id} className="flex gap-3">
                <span className="hand text-xl text-teal shrink-0" aria-hidden>
                  ✎
                </span>
                <div className="flex-1 min-w-0">
                  <AnswerBody
                    msg={m}
                    byId={byId}
                    locale={locale}
                    onUndo={undo?.id===m.id?undoMap:undefined}
                  />
                </div>
              </div>
            ),
          )}
          <div ref={endRef} />
        </div>
        <form
          className="mt-4 flex gap-2 items-end border-t border-line pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          <label htmlFor="chat-input" className="sr-only">
            {t.placeholder}
          </label>
          <textarea
            ref={inputRef}
            id="chat-input"
            rows={2}
            value={input}
            maxLength={500}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send(input);
              }
            }}
            placeholder={t.placeholder}
            className="flex-1 resize-none rounded-lg border-[1.5px] border-line bg-paper-light px-3 py-2 text-[15px] focus-ring"
          />
          {loading ? (
            <Button variant="secondary" onClick={() => abortRef.current?.abort()}>
              {t.stop}
            </Button>
          ) : (
            <Button type="submit" disabled={!input.trim()}>
              {t.send}
            </Button>
          )}
        </form>
      </section>

      <aside className="space-y-3">
        <div className="paper-card p-4 text-xs text-ink-soft">
          <h2 className="text-sm font-medium text-ink mb-1.5">{t.modelNow}</h2>
          <p className="break-all" data-testid="model-now">
            {modelNow}
          </p>
          <Link href={'/' + locale + '/settings'} className="mt-2 inline-block text-teal underline underline-offset-2 hover:text-teal/80 focus-ring">
            {t.openSettings} →
          </Link>
        </div>
        <div className="paper-card p-4">
          <h2 className="text-sm font-medium mb-3">{t.flowTitle}</h2>
          <ol className="relative space-y-3 text-xs text-ink-soft">
            <span className="absolute left-[9px] top-2 bottom-2 w-px bg-line" aria-hidden />
            {(locale === 'zh'
              ? ['先核对物种和问题。月份、科属等直接读取本地图鉴。', '描述性问题按可用索引检索。展开回答过程可核对实际方式和结果。', '模型未配置或不可用时，保留本地检索；可再编辑原问题。', '点击地图按钮才应用操作，可撤销上一步。']
              : ['Resolve the species. Read monthly counts and taxonomy from the atlas.', 'Check each answer for the actual retrieval method and sources.', 'If no model is available, local search and question editing remain available.', 'Map actions require a click and can be undone.']
            ).map((step, i) => (
              <li key={step} className="relative flex gap-2.5">
                <span className={'relative z-10 grid h-[19px] w-[19px] shrink-0 place-items-center rounded-full text-[10px] ' + 'bg-paper-deep text-ink-soft'}>
                  {i + 1}
                </span>
                <span className="pt-0.5 leading-relaxed">{step.replace('{count}', String(species.length))}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="paper-card p-4 space-y-2">
          <h2 className="text-sm font-medium mb-1">{t.examplesTitle}</h2>
          {t.examples.map((ex) => (
            <button
              key={ex}
              type="button"
              disabled={loading}
              onClick={() => void send(ex)}
              className="block w-full text-left text-sm px-3 py-2 rounded-md border border-line bg-paper-light hover:bg-paper-deep transition focus-ring disabled:opacity-50"
            >
              {ex}
            </button>
          ))}
        </div>
        {messages.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              abortRef.current?.abort();
              abortRef.current = null;
              firstInPanel.current = true;
              useJourney.setState({undo:null,lastAnswer:null});
              clearMessages();
            }}
          >
            {t.clear}
          </Button>
        )}
      </aside>
    </div>
  );
}

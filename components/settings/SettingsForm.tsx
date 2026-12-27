'use client';
import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import type { Locale } from '@/lib/data/schema';
import { PROVIDER_PRESETS, presetById } from '@/lib/ai/presets';
import { fmt } from '@/lib/i18n/dictionary';
import { messagesFor } from '@/lib/i18n/messages';
import { Button } from '@/components/ui/Button';
import { isComplete, useSettingsStore } from '@/stores/settingsStore';

interface Status {
  chat: { model: string; protocol: string } | null;
  vision: { model: string; protocol: string } | null;
  rag: { passages: number; vectors: boolean; model: string } | null;
  limits: { chat: number; identify: number; explain: number; settingsTest: number };
}

type TestState =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'ok'; ms: number; sample: string }
  | { kind: 'fail'; text: string };

const FIELD = 'w-full rounded-lg border-[1.5px] border-line bg-paper-light px-3 py-2 text-[15px] focus-ring disabled:opacity-60';

export function SettingsForm({ locale }: { locale: Locale }) {
  const t = messagesFor(locale).settings;
  const uid = useId();
  // 配置保存在浏览器里：等页面在浏览器中接管后再显示，避免与服务器渲染的内容不一致
  const hydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const s = useSettingsStore();
  const [status, setStatus] = useState<Status | null>(null);
  const [statusFailed, setStatusFailed] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [test, setTest] = useState<TestState>({ kind: 'idle' });
  const [cleared, setCleared] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch('/api/settings/status')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: Status) => alive && setStatus(j))
      .catch(() => alive && setStatusFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  const preset = presetById(s.presetId);
  const models = preset?.models ?? [];
  const picked = models.find((m) => m.id === s.model.trim());
  const complete = isComplete(s);
  const disabled = !hydrated;

  const pickPreset = (id: string) => {
    const p = presetById(id);
    if (!p) return;
    s.update({ presetId: id, protocol: p.protocol, baseURL: p.baseURL || s.baseURL, model: '' });
    setTest({ kind: 'idle' });
  };

  const runTest = async () => {
    if (!complete) {
      setTest({ kind: 'fail', text: t.testInvalid });
      return;
    }
    setTest({ kind: 'running' });
    try {
      const res = await fetch('/api/settings/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept-Language': locale },
        body: JSON.stringify({ protocol: s.protocol, baseURL: s.baseURL.trim(), apiKey: s.apiKey.trim(), model: s.model.trim() }),
      });
      const j = (await res.json().catch(() => null)) as { ok?: boolean; ms?: number; sample?: string; error?: string; detail?: string } | null;
      if (res.status === 429) setTest({ kind: 'fail', text: t.testRate });
      else if (j?.ok) setTest({ kind: 'ok', ms: j.ms ?? 0, sample: j.sample || '—' });
      else if (j?.error === 'unsafe-url') setTest({ kind: 'fail', text: t.testUnsafe });
      else if (j?.error === 'invalid') setTest({ kind: 'fail', text: t.testInvalid });
      else setTest({ kind: 'fail', text: fmt(t.testFail, { detail: j?.detail ?? 'HTTP ' + res.status }) });
    } catch {
      setTest({ kind: 'fail', text: fmt(t.testFail, { detail: 'network error' }) });
    }
  };

  const site = (m: Status['chat']) => (status ? (m ? m.model : t.siteNone) : statusFailed ? '—' : t.siteLoading);
  const ragText = !status
    ? statusFailed
      ? '—'
      : t.siteLoading
    : status.rag
      ? fmt(t.siteRagValue, { count: status.rag.passages, mode: status.rag.vectors ? t.ragHybrid : t.ragKeyword })
      : t.ragMissing;

  return (
    <div className="space-y-6">
      <section className="paper-card p-6" aria-labelledby={uid + '-site'}>
        <h2 id={uid + '-site'} className="hand text-2xl mb-4">
          {t.siteTitle}
        </h2>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[auto_1fr]" data-testid="site-status">
          <dt className="text-ink-faint">{t.siteChat}</dt>
          <dd className="break-all">{site(status?.chat ?? null)}</dd>
          <dt className="text-ink-faint">{t.siteVision}</dt>
          <dd className="break-all">{site(status?.vision ?? null)}</dd>
          <dt className="text-ink-faint">{t.siteRag}</dt>
          <dd>{ragText}</dd>
          <dt className="text-ink-faint">{t.siteLimits}</dt>
          <dd>{status ? fmt(t.siteLimitsValue, status.limits) : statusFailed ? '—' : t.siteLoading}</dd>
        </dl>
      </section>

      <section className="paper-card p-6 space-y-5" aria-labelledby={uid + '-mine'}>
        <h2 id={uid + '-mine'} className="hand text-2xl">
          {t.mineTitle}
        </h2>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 accent-teal"
            checked={hydrated && s.enabled}
            disabled={disabled}
            onChange={(e) => s.update({ enabled: e.target.checked })}
          />
          <span>
            <span className="block font-medium">{t.enable}</span>
            <span className="block text-sm text-ink-faint">{t.enableHint}</span>
          </span>
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={uid + '-preset'} className="mb-1 block text-sm font-medium">
              {t.preset}
            </label>
            <select id={uid + '-preset'} className={FIELD} value={hydrated ? s.presetId : 'openai'} disabled={disabled} onChange={(e) => pickPreset(e.target.value)}>
              {PROVIDER_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label[locale]}
                </option>
              ))}
            </select>
          </div>
          <fieldset>
            <legend className="mb-1 block text-sm font-medium">{t.protocol}</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2 py-2 text-[15px]">
              {(['openai', 'anthropic'] as const).map((p) => (
                <label key={p} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={uid + '-protocol'}
                    className="accent-teal"
                    checked={(hydrated ? s.protocol : 'openai') === p}
                    disabled={disabled}
                    onChange={() => s.update({ protocol: p })}
                  />
                  {p === 'openai' ? t.protocolOpenai : t.protocolAnthropic}
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        <div>
          <label htmlFor={uid + '-url'} className="mb-1 block text-sm font-medium">
            {t.baseURL}
          </label>
          <input
            id={uid + '-url'}
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            className={FIELD + ' mono'}
            placeholder="https://api.example.com/v1"
            value={hydrated ? s.baseURL : ''}
            disabled={disabled}
            onChange={(e) => s.update({ baseURL: e.target.value })}
            aria-describedby={uid + '-url-hint'}
          />
          <p id={uid + '-url-hint'} className="mt-1 text-xs text-ink-faint">
            {t.baseURLHint}
          </p>
        </div>

        <div>
          <label htmlFor={uid + '-key'} className="mb-1 block text-sm font-medium">
            {t.apiKey}
          </label>
          <div className="flex gap-2">
            <input
              id={uid + '-key'}
              type={showKey ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              className={FIELD + ' mono'}
              placeholder="sk-…"
              value={hydrated ? s.apiKey : ''}
              disabled={disabled}
              onChange={(e) => s.update({ apiKey: e.target.value })}
              aria-describedby={uid + '-key-hint'}
            />
            <Button variant="secondary" size="sm" className="shrink-0 whitespace-nowrap" onClick={() => setShowKey((v) => !v)} aria-pressed={showKey}>
              {showKey ? t.hide : t.show}
            </Button>
          </div>
          <p id={uid + '-key-hint'} className="mt-1 text-xs text-ink-faint">
            {t.apiKeyHint}
          </p>
        </div>

        <div>
          <label htmlFor={uid + '-model'} className="mb-1 block text-sm font-medium">
            {t.model}
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            {models.length > 0 && (
              <select
                aria-label={t.modelPick}
                className={FIELD + ' mono sm:w-56 sm:shrink-0'}
                value={hydrated && picked ? picked.id : ''}
                disabled={disabled}
                onChange={(e) => e.target.value && s.update({ model: e.target.value })}
              >
                <option value="">{t.modelCustom}</option>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id}
                    {m.vision === true ? t.visionYes : m.vision === false ? t.visionNo : ''}
                  </option>
                ))}
              </select>
            )}
            <input
              id={uid + '-model'}
              type="text"
              autoComplete="off"
              spellCheck={false}
              className={FIELD + ' mono'}
              placeholder={preset?.modelHint ?? ''}
              value={hydrated ? s.model : ''}
              disabled={disabled}
              onChange={(e) => s.update({ model: e.target.value })}
              aria-describedby={uid + '-model-hint'}
            />
          </div>
          <p id={uid + '-model-hint'} className="mt-1 text-xs text-ink-faint">
            {models.length > 0 ? t.modelPickHint : preset?.modelHint ? fmt(t.modelHint, { hint: preset.modelHint }) : t.modelHintEmpty}
          </p>
          {hydrated && picked?.vision === false && (
            <p className="mt-1 text-xs text-vermilion" data-testid="vision-warning">
              {t.textOnlyWarning}
            </p>
          )}
        </div>

        <p className="text-xs text-ink-faint">{t.visionNote}</p>

        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => void runTest()} disabled={disabled || test.kind === 'running'}>
            {test.kind === 'running' ? t.testing : t.test}
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              s.clear();
              setTest({ kind: 'idle' });
              setShowKey(false);
              setCleared(true);
            }}
            disabled={disabled}
          >
            {t.clear}
          </Button>
          <span className="text-xs text-ink-faint" role="status">
            {cleared ? t.cleared : hydrated && s.enabled && !complete ? t.incomplete : t.saved}
          </span>
        </div>
        <p role="status" aria-live="polite" data-testid="test-result" className={'text-sm ' + (test.kind === 'fail' ? 'text-vermilion' : 'text-teal')}>
          {test.kind === 'ok' && fmt(t.testOk, { ms: test.ms, sample: test.sample })}
          {test.kind === 'fail' && test.text}
        </p>
      </section>

      <section className="paper-card p-6" aria-labelledby={uid + '-local'}>
        <h2 id={uid + '-local'} className="hand text-2xl mb-4">
          {t.localTitle}
        </h2>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 accent-teal"
            checked={hydrated && s.localOnly}
            disabled={disabled}
            onChange={(e) => s.update({ localOnly: e.target.checked })}
          />
          <span>
            <span className="block font-medium">{t.localOnly}</span>
            <span className="block text-sm text-ink-faint">{t.localHint}</span>
          </span>
        </label>
      </section>

      <section className="paper-card p-6" aria-labelledby={uid + '-privacy'}>
        <h2 id={uid + '-privacy'} className="hand text-2xl mb-4">
          {t.privacyTitle}
        </h2>
        <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed">
          {t.privacy.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}

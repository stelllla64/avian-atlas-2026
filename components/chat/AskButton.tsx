'use client';
import dynamic from 'next/dynamic';
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import type { IndexEntry, Locale } from '@/lib/data/schema';
import { messagesFor } from '@/lib/i18n/messages';
import { exampleQuery } from '@/lib/data/journey';
import { useAssistantStore } from '@/stores/assistantStore';
import { useMapStore } from '@/stores/mapStore';
import { useJourney } from '@/stores/journeyStore';
import { BirdName } from '@/components/bird/BirdName';
import { FieldIcon } from '@/components/ui/FieldIcon';

const Chat = dynamic(() => import('./ChatPanel').then((m) => m.ChatPanel), { ssr: false });

export function closeAsk() {
  useAssistantStore.setState({ panelOpen: false });
  if (location.hash === '#ask' && history.state?.avianDrawer) window.history.back();
}
export function AskButton({ entry, locale }: { entry: IndexEntry; locale: Locale }) {
  return (
    <button
      type="button"
      className="field-secondary ask-now"
      data-testid="ask-current"
      aria-haspopup="dialog"
      onClick={() => {
        const m = useMapStore.getState();
        m.stopMigration();
        const month = entry.id === m.highlightedSpeciesId ? m.currentMonth : 0;
        useJourney.setState({ panelBird: entry, draft: exampleQuery(entry, locale, month) });
        useAssistantStore.setState({ panelOpen: true });
      }}
    >
      <FieldIcon name="chat" size={16} />
      {messagesFor(locale).nav.chat}
    </button>
  );
}

/** 与原问答页共用会话和服务；不在每个详情页重复传输图鉴索引。 */
export function AskDrawer({ locale }: { locale: Locale }) {
  const ref = useRef<HTMLDialogElement>(null);
  const pathname = usePathname();
  const active = useAssistantStore((s) => s.panelOpen);
  const loading = useAssistantStore((s) => s.loading);
  const bird = useJourney((s) => s.panelBird);
  const where = pathname.endsWith('/atlas') || pathname.includes('/species/');
  const open = where && active;
  const t = messagesFor(locale);
  const { data, isError, refetch } = useQuery({
    queryKey: ['field-index'],
    enabled: open,
    staleTime: Infinity,
    queryFn: async (): Promise<IndexEntry[]> => {
      const r = await fetch('/data/index.json');
      if (!r.ok) throw new Error('index');
      return (await r.json()).species;
    },
  });
  useEffect(() => {
    const popup = ref.current;
    if (!popup) return;
    if (!open) {
      popup.close();
      return;
    }
    if (!popup.open) popup.showModal();
    if (location.hash !== '#ask')
      history.pushState({ avianDrawer: true }, '', location.pathname + location.search + '#ask');
    const pop = () => {
      if (location.hash !== '#ask') useAssistantStore.setState({ panelOpen: false });
    };
    window.addEventListener('popstate', pop);
    return () => {
      popup.close();
      window.removeEventListener('popstate', pop);
    };
  }, [open, pathname]);
  return (
    <dialog
      ref={ref}
      className="ask-sheet"
      onCancel={(e) => {
        e.preventDefault();
        closeAsk();
      }}
      onClick={(e) => {
        if (e.target === ref.current) closeAsk();
      }}
      aria-label={t.chat.title}
    >
      <div className="ask-inner">
        <header>
          <div>
            <h2 className="hand">{t.chat.title}</h2>
            {bird && <BirdName names={bird.names} locale={locale} />}
          </div>
          <button type="button" aria-label={t.common.close} onClick={closeAsk}>
            <FieldIcon name="close" size={22} />
          </button>
        </header>
        {isError ? (
          <button type="button" onClick={() => void refetch()}>
            {locale === 'zh' ? '重新读取图鉴' : 'Reload atlas'}
          </button>
        ) : data && where && (open || loading) ? (
          <Chat species={data} locale={locale} embedded />
        ) : (
          <p>{t.common.loading}</p>
        )}
      </div>
    </dialog>
  );
}

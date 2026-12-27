'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import type { IndexEntry, Locale } from '@/lib/data/schema';
import { mapPath } from '@/lib/data/journey';
import { messagesFor } from '@/lib/i18n/messages';
import { snapshot, useJourney, type Stop } from '@/stores/journeyStore';
import { useAssistantStore } from '@/stores/assistantStore';
import { useMapStore } from '@/stores/mapStore';
import { FieldIcon } from '../ui/FieldIcon';

const route = (url: string) => url.split(/[?#]/)[0].replace(/^\/(zh|en)(\/|$)/, '/');
let current = '';
let returning = false;
let remembered = 0;
let wasPanel = false;
let previousView: ReturnType<typeof snapshot> | undefined;
function paused() {
  document.querySelectorAll('audio').forEach((a) => a.pause());
}
function navPrompt(zh: boolean) {
  const s = useJourney.getState().userTask;
  if (!s && !useAssistantStore.getState().loading) return true;
  return window.confirm(
    s === 'recording'
      ? zh
        ? '正在录音。停止并离开会放弃这段录音。'
        : 'Stop and discard this recording?'
      : zh
        ? '处理尚未完成。停止并离开？取消可留在当前页面。'
        : 'Stop and leave? Cancel to keep waiting.',
  );
}

/** 只记本标签页中已发生的站内跳转，不将个人上传内容写进 URL 或 storage。 */
export function JourneyObserver({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  useEffect(() => {
    const next = route(pathname);
    const state = useJourney.getState();
    const trail = state.trail;
    const last = trail.at(-1);
    if (current && current !== next) {
      if (returning && last?.path === next) {
        useJourney.setState({ trail: trail.slice(0, -1), restoreMap: last.atlas ?? null });
        if (last.panel) useAssistantStore.setState({ panelOpen: true });
        const scroll = last.scroll;
        requestAnimationFrame(() => window.scrollTo({ top: scroll, behavior: 'instant' }));
      } else {
        const record: Stop = {
          path: current,
          scroll: remembered,
          panel: wasPanel,
          label: current === '/quiz' ? state.quizLabel : undefined,
        };
        if (current === '/atlas') record.atlas = previousView;
        useJourney.setState({ trail: [...trail.slice(-39), record] });
      }
      if (!returning || !last?.panel) useAssistantStore.setState({ panelOpen: false });
      paused();
    }
    current = next;
    returning = false;
    wasPanel = false;
    const remember = () => {
      remembered = window.scrollY;
      wasPanel = useAssistantStore.getState().panelOpen;
      if (current === '/atlas') previousView = snapshot();
    };
    const pop = () => {
      remember();
      returning = true;
    };
    const click = (event: MouseEvent) => {
      const a = event.target instanceof Element ? event.target.closest('a') : null;
      if (
        !a ||
        a.target === '_blank' ||
        a.origin !== location.origin ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        a.pathname === location.pathname
      )
        return;
      if (!navPrompt(locale === 'zh')) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      remember();
      returning = false;
      paused();
    };
    const unload = (e: BeforeUnloadEvent) => {
      if (useJourney.getState().userTask || useAssistantStore.getState().loading) e.preventDefault();
    };
    const play = (e: Event) => {
      if (e.target instanceof HTMLAudioElement)
        document.querySelectorAll('audio').forEach((a) => {
          if (a !== e.target) a.pause();
        });
    };
    window.addEventListener('popstate', pop, true);
    window.addEventListener('beforeunload', unload);
    document.addEventListener('click', click, true);
    document.addEventListener('play', play, true);
    return () => {
      window.removeEventListener('popstate', pop, true);
      window.removeEventListener('beforeunload', unload);
      document.removeEventListener('click', click, true);
      document.removeEventListener('play', play, true);
    };
  }, [pathname, locale]);
  return null;
}

export function ReturnLink({
  locale,
  fallback = 'atlas',
  optional = false,
}: {
  locale: Locale;
  fallback?: string;
  optional?: boolean;
}) {
  const stop = useJourney((s) => s.trail.at(-1));
  const t = messagesFor(locale);
  const router = useRouter();
  const zh = locale === 'zh';
  if (!stop && optional) return null;
  const key = (stop?.path.slice(1).split('/')[0] ?? fallback) || 'home';
  const source =
    stop?.label ||
    (
      {
        species: zh ? '物种详情' : 'species',
        listen: zh ? '听音识别' : 'sound ID',
        identify: zh ? '拍照识别' : 'photo ID',
      } as Record<string, string>
    )[key] ||
    t.nav[key as keyof typeof t.nav] ||
    t.nav.home;
  return (
    <Link
      href={'/' + locale + (stop?.path ?? '/' + fallback)}
      className="journey-back"
      onClick={(e) => {
        if (stop && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
          e.preventDefault();
          returning = true;
          router.back();
        }
      }}
    >
      <FieldIcon name="back" size={16} />
      {zh ? '返回' : 'Back to '}
      {source}
    </Link>
  );
}

export function MapLink({
  locale,
  entry,
  month,
  className,
  children,
}: {
  locale: Locale;
  entry: Pick<IndexEntry, 'id'>;
  month?: number;
  className?: string;
  children?: ReactNode;
}) {
  const backToMap = useJourney((s) => s.trail.at(-1)?.path === '/atlas');
  const router = useRouter();
  return (
    <Link
      prefetch={false}
      href={mapPath(locale, entry.id, month)}
      className={className ?? 'field-link'}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        const map = useMapStore.getState();
        if (
          backToMap &&
          map.highlightedSpeciesId === entry.id &&
          (month === undefined || month === map.currentMonth)
        ) {
          e.preventDefault();
          returning = true;
          router.back();
        }
      }}
    >
      {children ?? (
        <>
          <FieldIcon name="map" size={15} />
          {locale === 'zh' ? '看分布' : 'Range'}
        </>
      )}
    </Link>
  );
}

/** 页面缓存淘汰后也能恢复刚刚完成的任务；不写入磁盘。 */
const temp = new Map<string, unknown>();
export function useTaskValue<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() =>
    typeof window !== 'undefined' && temp.has(key) ? (temp.get(key) as T) : initial,
  );
  useEffect(() => {
    temp.set(key, value);
  }, [key, value]);
  return [value, setValue] as const;
}

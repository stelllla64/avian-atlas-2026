import { ReturnLink } from '@/components/layout/Journey';
import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadIndex } from '@/lib/data/loader';
import { getDictionary, fmt } from '@/lib/i18n/dictionary';
import { hasLocale } from '@/lib/i18n/config';
import { IUCN_LABELS, REALM_LABELS, THREATENED } from '@/lib/data/labels';
import type { IucnCode, Realm } from '@/lib/data/schema';
import { SpeciesCard } from '@/components/ui/SpeciesCard';
import { IucnTag } from '@/components/ui/IucnTag';

const ORDER: IucnCode[] = ['EW', 'CR', 'EN', 'VU'];

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(locale)) return {};
  const t = await getDictionary(locale);
  return { title: t.endangered.title + ' · ' + t.common.brand };
}

export default async function EndangeredPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(locale)) notFound();
  const t = await getDictionary(locale);
  const e = t.endangered;
  const index = await loadIndex();
  const threatened = index.species.filter((s) => (THREATENED as readonly string[]).includes(s.iucn));
  const groups = ORDER.map((code) => ({ code, list: threatened.filter((s) => s.iucn === code) })).filter((g) => g.list.length);
  const migratory = threatened.filter((s) => s.migratory).length;

  const realmCounts = new Map<Realm, number>();
  for (const s of threatened) for (const r of s.realms) realmCounts.set(r, (realmCounts.get(r) ?? 0) + 1);
  const realms = [...realmCounts.entries()].sort((a, b) => b[1] - a[1]);
  const maxRealm = Math.max(1, ...realms.map(([, n]) => n));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-16 space-y-10">
      <header className="max-w-3xl">
        <ReturnLink locale={locale} optional/>
        <h1 className="hand text-4xl mb-2">{e.title}</h1>
        <p className="text-ink-soft">{fmt(e.lead, { count: threatened.length })}</p>
        <p className="mt-3 text-sm text-ink-faint leading-relaxed">{e.intro}</p>
      </header>

      <section className="grid gap-4 md:grid-cols-[2fr_3fr]">
        <div className="paper-card p-5">
          <h2 className="text-sm font-semibold text-ink-soft mb-3">{e.byStatus}</h2>
          <div className="text-4xl hand">{threatened.length}</div>
          <div className="text-xs text-ink-faint mb-4">{e.total} · {fmt(e.migratoryShare, { n: migratory })}</div>
          <ul className="space-y-2">
            {groups.map((g) => (
              <li key={g.code}>
                <a href={'#iucn-' + g.code} className="flex items-center justify-between gap-3 rounded-md px-2 py-1 hover:bg-paper-deep focus-ring">
                  <IucnTag code={g.code} locale={locale} />
                  <span className="text-sm tabular-nums">{fmt(e.statusCount, { n: g.list.length })}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div className="paper-card p-5">
          <h2 className="text-sm font-semibold text-ink-soft mb-3">{e.realmTitle}</h2>
          <ul className="space-y-2">
            {realms.map(([r, n]) => (
              <li key={r} className="grid grid-cols-[7.5rem_1fr_2.5rem] items-center gap-2 text-sm">
                <span className="truncate">{REALM_LABELS[r][locale]}</span>
                <span className="h-3 rounded-full bg-paper-deep overflow-hidden">
                  <span className="block h-full rounded-full bg-vermilion/80" style={{ width: (n / maxRealm) * 100 + '%' }} />
                </span>
                <span className="text-right tabular-nums text-ink-soft">{n}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {groups.map((g) => (
        <section key={g.code} id={'iucn-' + g.code} className="scroll-mt-20">
          <h2 className="flex flex-wrap items-center gap-3 mb-4">
            <span className="h-3 w-3 rounded-full" style={{ background: IUCN_LABELS[g.code].color }} aria-hidden />
            <span className="hand text-2xl">{IUCN_LABELS[g.code][locale]}</span>
            <span className="text-sm text-ink-faint">{g.code} · {fmt(e.statusCount, { n: g.list.length })}</span>
            <Link className="field-link ml-auto" href={'/'+locale+'/atlas?group='+g.code}>{locale==='zh'?'在地图查看本组':'Map this group'} →</Link>
          </h2>
          <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
            {g.list.map((s) => (
              <SpeciesCard carry key={s.id} species={s} locale={locale} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

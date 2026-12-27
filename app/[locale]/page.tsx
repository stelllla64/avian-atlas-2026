import { ViewTransition } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { hasLocale } from '@/lib/i18n/config';
import { fmt, getDictionary } from '@/lib/i18n/dictionary';
import { loadIndex, loadSpeciesMany } from '@/lib/data/loader';
import { IUCN_LABELS, THREATENED } from '@/lib/data/labels';
import { IUCN_CODES } from '@/lib/data/schema';
import { SpeciesCard } from '@/components/ui/SpeciesCard';
import { ParallaxHero } from '@/components/home/ParallaxHero';

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(locale)) notFound();
  const t = await getDictionary(locale);
  const index = await loadIndex();
  const all = index.species;
  const recordings = await loadSpeciesMany(['alcedo-atthis','alauda-arvensis']);
  const samples = Object.entries(recordings).flatMap(([id,sp])=>sp.audio?[{id,names:sp.names,illustration:sp.illustration,audio:sp.audio}]:[]);

  const threatened = all.filter((s) => THREATENED.includes(s.iucn)).length;
  const migratory = all.filter((s) => s.migratory).length;
  const countries = new Set(all.flatMap((s) => s.countries)).size;
  const cells = all.reduce((sum, s) => sum + s.cellCount, 0);
  const stats = [
    { label: t.home.stats.species, value: index.count },
    { label: t.home.stats.threatened, value: threatened },
    { label: t.home.stats.migratory, value: migratory },
    { label: t.home.stats.countries, value: countries },
    { label: t.home.stats.cells, value: cells },
  ];

  const featured = all
    .filter((s) => s.featured && s.illustration)
    .sort((a, b) => IUCN_CODES.indexOf(b.iucn) - IUCN_CODES.indexOf(a.iucn))
    .slice(0, 10);

  const spectrum = IUCN_CODES.map((code) => ({ code, n: all.filter((s) => s.iucn === code).length })).filter((x) => x.n > 0);
  const nf = new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en');

  return (
    <ViewTransition exit={{ 'from-field': 'fold-away',default:'none' }} default="none">
    <div className="home-flow">
      <ParallaxHero
        locale={locale}
        samples={samples}
        text={{
          title: t.home.title,
          titleEn: t.home.titleEn,
          subtitle: t.home.subtitle,
          enter: t.home.enter,
          endangeredCta: t.home.endangeredCta,
          scrollHint: t.home.scrollHint,
        }}
      />

      <section className="home-lead max-w-3xl mx-auto px-4 sm:px-6 pt-6 pb-10 text-center">
        <p className="text-lg leading-relaxed text-ink-soft">{fmt(t.home.lead, { count: index.count })}</p>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 -mt-2">
        <dl className="home-figures grid grid-cols-2 sm:grid-cols-5 gap-3">
          {stats.map((s) => (
            <div key={s.label} className="paper-card p-4 text-center">
              <dd className="hand text-3xl font-bold text-teal">{nf.format(s.value)}</dd>
              <dt className="text-xs text-ink-faint mt-1">{s.label}</dt>
            </div>
          ))}
        </dl>
      </section>

      <section className="home-features max-w-7xl mx-auto px-4 sm:px-6 mt-16">
        <h2 className="hand text-3xl font-bold mb-6">{t.home.featuresTitle}</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {t.home.features.map((f, i) => (
            <Link key={f.title} href={'/' + locale + '/' + (i===1?'atlas?bird=alauda-arvensis&month=4':f.href)} className="paper-card p-5 hover:-translate-y-1 transition block">
              <span className="hand text-3xl text-vermilion">{String(i + 1).padStart(2, '0')}</span>
              <h3 className="text-lg font-bold mt-2 mb-2">{f.title}</h3>
              <p className="text-sm text-ink-soft leading-relaxed">{f.desc}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 mt-16">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="hand text-3xl font-bold">{t.home.featuredTitle}</h2>
            <p className="text-ink-soft mt-1">{t.home.featuredLead}</p>
          </div>
          <Link href={'/' + locale + '/atlas'} className="text-teal hover:underline">
            {fmt(t.home.featuredMore, { count: index.count })} →
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {featured.map((s) => (
            <SpeciesCard key={s.id} species={s} locale={locale} />
          ))}
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 mt-16">
        <h2 className="hand text-3xl font-bold">{t.home.spectrumTitle}</h2>
        <p className="text-ink-soft mt-1 mb-5">{t.home.spectrumLead}</p>
        <div className="paper-card p-5">
          <div className="flex h-10 rounded-md overflow-hidden ink-border" role="img" aria-label={t.home.spectrumTitle}>
            {spectrum.map(({ code, n }) => (
              <div key={code} style={{ flexGrow: n, background: IUCN_LABELS[code].color }} title={IUCN_LABELS[code][locale] + ' ' + n} />
            ))}
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-2 mt-4 text-sm">
            {spectrum.map(({ code, n }) => (
              <li key={code} className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-sm" style={{ background: IUCN_LABELS[code].color }} aria-hidden="true" />
                <span>{IUCN_LABELS[code][locale]}</span>
                <span className="text-ink-faint">{n}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 mt-20 mb-6">
        <div className="relative overflow-hidden rounded-2xl border border-line bg-linear-to-br from-paper-light via-paper to-[#e3eee9] px-6 py-12 text-center">
          <h2 className="hand text-3xl sm:text-4xl">{t.home.endTitle}</h2>
          <p className="mt-3 text-ink-soft">{fmt(t.home.endLead, { count: index.count })}</p>
          <Link
            href={'/' + locale + '/atlas'}
            className="mt-7 inline-flex items-center gap-2 rounded-full bg-teal px-8 py-3 text-lg text-paper-light shadow-[0_10px_30px_-12px_rgba(47,111,107,0.7)] transition hover:-translate-y-0.5 hover:bg-[#285f5b] focus-ring"
          >
            {t.home.enter} →
          </Link>
        </div>
      </section>
    </div>
    </ViewTransition>
  );
}

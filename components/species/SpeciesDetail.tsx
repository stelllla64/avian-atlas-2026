import { ViewTransition, type ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import type { IndexEntry, Locale, Species } from '@/lib/data/schema';
import type { MessageDict } from '@/lib/i18n/dictionary';
import { audioCredit, fmt } from '@/lib/i18n/dictionary';
import { birdNameText } from '@/lib/i18n/birdName';
import { BirdName } from '@/components/bird/BirdName';
import { IucnTag } from '@/components/ui/IucnTag';
import { DIET_LABELS, HABITAT_LABELS, REALM_LABELS } from '@/lib/data/labels';
import { RangeMap } from './RangeMap';
import { MapLink,ReturnLink } from '@/components/layout/Journey';
import { AskButton } from '@/components/chat/AskButton';
import { FieldIcon } from '@/components/ui/FieldIcon';
import { ReferencePhoto } from './ReferencePhoto';
import { ShareButton } from './ShareButton';
import { BirdCallPlayer } from './BirdCallPlayer';
import { FavoriteButton } from '@/components/favorites/FavoriteButton';

interface SpeciesDetailProps {
  species: Species;
  locale: Locale;
  t: MessageDict;
  prev: IndexEntry | null;
  next: IndexEntry | null;
}

const linkBtn = (v: 'primary' | 'ghost') => v === 'primary' ? 'field-action focus-ring' : 'field-link focus-ring';

function countryNames(codes: string[], locale: Locale): string[] {
  let dn: Intl.DisplayNames | null = null;
  try {
    dn = new Intl.DisplayNames([locale === 'zh' ? 'zh-CN' : 'en'], { type: 'region' });
  } catch {
    dn = null;
  }
  return codes.map((c) => {
    try {
      return dn?.of(c.toUpperCase()) ?? c;
    } catch {
      return c;
    }
  });
}

export default function SpeciesDetail({ species, locale, t, prev, next }: SpeciesDetailProps) {
  const s = t.species;
  const nameText = birdNameText(species.names, locale);
  const colon = locale === 'zh' ? '：' : ': ';
  const description = species.description[locale] ?? '';
  const wiki = species.wiki[locale] ?? species.wiki[locale === 'zh' ? 'en' : 'zh'];
  const maxMonth = Math.max(1, ...species.months);
  const countries = countryNames(species.countries, locale);
  const nf = new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en');

  const facts: { label: string; value: ReactNode }[] = [
    { label: s.size, value: species.sizeCm + ' ' + s.cm },
    { label: s.habitat, value: species.habitat.map((h) => HABITAT_LABELS[h]?.[locale] ?? h).join(' · ') },
    { label: s.diet, value: species.diet.map((d) => DIET_LABELS[d]?.[locale] ?? d).join(' · ') },
    { label: s.realms, value: species.realms.map((r) => REALM_LABELS[r]?.[locale] ?? r).join(' · ') },
    { label: s.migratory, value: species.migratory ? s.migrant : s.resident },
    { label: s.occurrences, value: nf.format(species.occurrences) + ' ' + s.unit },
    { label: s.cells, value: nf.format(species.distribution.length) },
  ];

  return (
    <article className="natural-page mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <ReturnLink locale={locale}/>

      <header className="mt-4 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
        <div>
          <h1 className="hand text-4xl text-ink sm:text-5xl">
            <BirdName names={species.names} locale={locale} />
          </h1>
          <p className="mt-2 text-sm text-ink-soft">
            {s.order}{colon}{species.order[locale]} <i className="text-ink-faint">{species.order.la}</i>
            <span className="mx-2 text-line">|</span>
            {s.family}{colon}{species.family[locale]} <i className="text-ink-faint">{species.family.la}</i>
          </p>
        </div>
        <div className="profile-links flex flex-wrap items-center gap-3">
          <IucnTag code={species.iucn} locale={locale} />
          <FavoriteButton locale={locale} id={species.id} addLabel={s.favorite} savedLabel={s.favorited} />
          <ShareButton title={nameText} label={s.share} copiedLabel={s.copied} />
          <AskButton entry={species} locale={locale}/>
          <MapLink locale={locale} entry={species} className={linkBtn('primary')}><FieldIcon name="map" size={16}/>{s.openInAtlas}</MapLink>
        </div>
      </header>

      <div className="species-spread mt-8 grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          {species.illustration ? (
            <figure className="profile-art">
              <ViewTransition name={'illustration-'+species.id} share="shared-bird" default="none">
              <Image
                src={species.illustration}
                alt={nameText}
                width={768}
                height={768}
                unoptimized
                loading="eager"
                fetchPriority="high"
                className="h-auto w-full bg-paper-light object-contain"
              />
              </ViewTransition>
              <figcaption className="px-4 py-3 text-xs text-ink-faint">
                {s.illustration} · {s.illustrationNote}
              </figcaption>
            </figure>
          ) : null}


        </div>

        <aside className="space-y-6 lg:col-span-2">
          {species.audio ? (
            <BirdCallPlayer
              src={species.audio.src}
              source={species.audio.source}
              credit={audioCredit(s.audioCredit, species.audio, locale)}
              labels={{ play: s.audioPlay, pause: s.audioPause, title: species.audio.kind === 'mimic' ? (locale==='zh'?'拟声示例 · 非野外鸣声':'Mimicry · not a field call') : s.audio }}
            />
          ) : ['balaeniceps-rex','sitta-yunnanensis'].includes(species.id) ? (
            <p className="paper-card p-4 text-sm text-ink-soft">{locale==='zh'?'暂无核实过的野外鸣声，暂不提供试听。':'No verified field recording is available yet.'}</p>
          ) : null}
          {species.audio?.kind === 'mimic' && <p className="text-sm text-ink-soft">{locale==='zh'?'这段录音是鹦鹉模仿人声，可能触发人声标签，不用于听音测验。':'This parrot mimics speech and may trigger a human voice label. Excluded from the quiz.'}</p>}
          <section className="profile-facts p-5">
            <dl className="divide-y divide-line/70 text-sm">
              {facts.map((f) => (
                <div key={f.label} className="flex justify-between gap-4 py-2">
                  <dt className="shrink-0 text-ink-soft">{f.label}</dt>
                  <dd className="text-right text-ink">{f.value}</dd>
                </div>
              ))}
            </dl>
            {countries.length > 0 ? (
              <details className="country-details mt-4">
                <summary>{s.countries} · {countries.length}</summary>
                <p className="mt-1 text-sm leading-relaxed text-ink">{countries.join(locale === 'zh' ? '、' : ', ')}</p>
              </details>
            ) : null}
          </section>

        </aside>
      </div>
      <div className="profile-reading">
          <ReferencePhoto id={species.id} photo={species.photo} locale={locale} alt={nameText}/>
          {description ? (
            <section className="paper-card rounded-[var(--radius-card)] p-5">
              <h2 className="hand text-xl">{s.description}</h2>
              <div className="mt-3 space-y-3 text-sm leading-relaxed text-ink">
                {description.split('\n').filter(Boolean).map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-3 text-sm">
                {wiki ? (
                  <a href={wiki} target="_blank" rel="noopener noreferrer" className="text-indigo underline-offset-2 hover:underline">
                    {s.wiki} ↗
                  </a>
                ) : null}
                <a href={'https://www.gbif.org/species/' + species.gbifKey} target="_blank" rel="noopener noreferrer" className="text-indigo underline-offset-2 hover:underline">
                  {s.gbif} ↗
                </a>
              </div>
              <p className="mt-3 text-xs text-ink-faint">
                <a href={species.iucnSource.url} target="_blank" rel="noopener noreferrer" className="hover:text-vermilion">
                  {fmt(s.iucnSource, { name: species.iucnSource.name, year: species.iucnSource.year })}
                </a>
              </p>
            </section>
          ) : null}
      </div>

      <section className="profile-range paper-card mt-6 rounded-[var(--radius-card)] p-5">
        <div className="flex items-center justify-between gap-3"><h2 className="hand text-xl">{s.distribution}</h2>
          <MapLink locale={locale} entry={species}>{locale==='zh'?'展开地图':'Expand map'} <FieldIcon name="arrow"/></MapLink>
        </div>
        <div className="mt-3 range-preview">
          <RangeMap species={species} locale={locale} />
          <MapLink entry={species} locale={locale} className="range-open"><span className="sr-only">{s.openInAtlas}</span></MapLink>
        </div>
      </section>

      <section className="paper-card mt-6 rounded-[var(--radius-card)] p-5">
        <h2 className="hand text-xl">{s.months}</h2>
        <p className="text-xs text-ink-faint">{s.monthsDesc}{species.monthly?(locale==='zh'?' · 点月份查看当月分布':' · Choose a month to see its range'):''}</p>
        <div className="profile-months mt-4 flex h-40 items-end gap-1.5" role="group" aria-label={s.months + ' ' + nameText}>
          {species.months.map((v, i) => (
            <div key={i} className="relative flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[10px] text-ink-faint">{v > 0 ? nf.format(v) : ''}</span>
              <div
                className="w-full rounded-t-sm bg-teal/80"
                style={{ height: Math.max(2, (v / maxMonth) * 79) + '%' }}
                title={t.common.months[i] + colon + nf.format(v)}
              />
              <span className="text-[10px] text-ink-soft">{t.common.monthsShort[i]}</span>
              {species.monthly&&<MapLink locale={locale} entry={species} month={i+1} className="range-open"><span className="sr-only">{t.common.months[i]} · {nf.format(v)} · {s.openInAtlas}</span></MapLink>}
            </div>
          ))}
        </div>
      </section>

      <nav className="mt-8 flex flex-wrap justify-between gap-3" aria-label={nameText}>
        {prev ? (
          <Link href={'/' + locale + '/species/' + prev.id} className={linkBtn('ghost')}>
            ← {birdNameText(prev.names, locale)}
          </Link>
        ) : <span />}
        {next ? (
          <Link href={'/' + locale + '/species/' + next.id} className={linkBtn('ghost')}>
            {birdNameText(next.names, locale)} →
          </Link>
        ) : null}
      </nav>
    </article>
  );
}

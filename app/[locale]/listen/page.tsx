import { ViewTransition } from 'react';
import { ReturnLink } from '@/components/layout/Journey';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadIndex, loadSpeciesMany } from '@/lib/data/loader';
import type { Audio } from '@/lib/data/schema';
import { getDictionary } from '@/lib/i18n/dictionary';
import { hasLocale } from '@/lib/i18n/config';
import { SoundIdentifier } from '@/components/listen/SoundIdentifier';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(locale)) return {};
  const t = await getDictionary(locale);
  return { title: t.listen.title + ' · ' + t.common.brand };
}

export default async function ListenPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(locale)) notFound();
  const t = await getDictionary(locale);
  const index = await loadIndex();
  const full = await loadSpeciesMany(index.species.map((s) => s.id));
  const audio: Record<string, Audio> = {};
  for (const [id, sp] of Object.entries(full)) if (sp.audio && sp.audio.kind !== 'mimic') audio[id] = sp.audio;

  return (
    <ViewTransition enter={{ 'from-field': 'sound-lift',default:'none' }} default="none">
    <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-16 space-y-6">
      <header className="max-w-3xl">
        <ReturnLink locale={locale} optional/>
        <h1 className="hand text-4xl mb-2">{t.listen.title}</h1>
        <p className="text-ink-soft">{t.listen.lead}</p>
      </header>
      <SoundIdentifier species={index.species} audio={audio} locale={locale} />
    </div>
    </ViewTransition>
  );
}

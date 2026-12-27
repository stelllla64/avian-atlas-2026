import { ReturnLink } from '@/components/layout/Journey';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadIndex, loadSpeciesMany } from '@/lib/data/loader';
import type { Audio } from '@/lib/data/schema';
import { getDictionary, fmt } from '@/lib/i18n/dictionary';
import { hasLocale } from '@/lib/i18n/config';
import { SoundQuiz } from '@/components/quiz/SoundQuiz';
import { ROUND_SIZE } from '@/lib/data/quiz';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(locale)) return {};
  const t = await getDictionary(locale);
  return { title: t.quiz.title + ' · ' + t.common.brand };
}

export default async function QuizPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(locale)) notFound();
  const t = await getDictionary(locale);
  const index = await loadIndex();
  const full = await loadSpeciesMany(index.species.map((s) => s.id));
  const audio: Record<string, Audio> = {};
  for (const [id, sp] of Object.entries(full)) if (sp.audio && sp.audio.kind !== 'mimic') audio[id] = sp.audio;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-16 space-y-6">
      <header className="max-w-3xl">
        <ReturnLink locale={locale} optional/>
        <h1 className="hand text-4xl mb-2">{t.quiz.title}</h1>
        <p className="text-ink-soft">{fmt(t.quiz.lead, { size: ROUND_SIZE, count: Object.keys(audio).length })}</p>
      </header>
      <SoundQuiz species={index.species} audio={audio} locale={locale} />
    </div>
  );
}

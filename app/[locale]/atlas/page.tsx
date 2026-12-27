import { notFound } from 'next/navigation';
import { loadIndex } from '@/lib/data/loader';
import { getDictionary, fmt } from '@/lib/i18n/dictionary';
import { hasLocale } from '@/lib/i18n/config';
import { ReturnLink } from '@/components/layout/Journey';
import { AtlasShell } from '@/components/atlas/AtlasShell';

export default async function AtlasPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(locale)) notFound();

  const t = await getDictionary(locale);
  const index = await loadIndex();

  return (
    <div className="pb-16">
      <div className="atlas-page max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-5">
        <header className="atlas-heading">
          <ReturnLink locale={locale} optional/>
          <h1 className="hand text-4xl mb-2">{t.atlas.title}</h1>
          <p className="text-ink-soft">{fmt(t.atlas.lead, { count: index.species.length })}</p>
        </header>
        <AtlasShell species={index.species} locale={locale} />
      </div>
    </div>
  );
}

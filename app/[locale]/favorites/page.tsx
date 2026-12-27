import { ReturnLink } from '@/components/layout/Journey';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadIndex } from '@/lib/data/loader';
import { getDictionary } from '@/lib/i18n/dictionary';
import { hasLocale } from '@/lib/i18n/config';
import { FavoritesList } from '@/components/favorites/FavoritesList';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(locale)) return {};
  const t = await getDictionary(locale);
  return { title: t.favorites.title + ' · ' + t.common.brand };
}

export default async function FavoritesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(locale)) notFound();
  const t = await getDictionary(locale);
  const index = await loadIndex();
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-16 space-y-6">
      <header className="max-w-3xl">
        <ReturnLink locale={locale} optional/>
        <h1 className="hand text-4xl mb-2">{t.favorites.title}</h1>
        <p className="text-ink-soft">{t.favorites.lead}</p>
      </header>
      <FavoritesList species={index.species} locale={locale} />
    </div>
  );
}

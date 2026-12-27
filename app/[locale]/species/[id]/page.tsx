import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadIndex, loadSpecies } from '@/lib/data/loader';
import { hasLocale, LOCALES } from '@/lib/i18n/config';
import { getDictionary } from '@/lib/i18n/dictionary';
import { birdNameText } from '@/lib/i18n/birdName';
import SpeciesDetail from '@/components/species/SpeciesDetail';

type Props = {
  params: Promise<{ locale: string; id: string }>;
};

export async function generateStaticParams() {
  const index = await loadIndex();
  return index.species.flatMap((s) => LOCALES.map((locale) => ({ locale, id: s.id })));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  if (!hasLocale(locale)) return {};
  const species = await loadSpecies(id);
  if (!species) return {};
  const t = await getDictionary(locale);
  return {
    title: birdNameText(species.names, locale) + ' | ' + t.common.brand,
    description: (species.description[locale] ?? '').slice(0, 160),
  };
}

export default async function SpeciesPage({ params }: Props) {
  const { locale, id } = await params;
  if (!hasLocale(locale)) notFound();
  const species = await loadSpecies(id);
  if (!species) notFound();
  const [index, t] = await Promise.all([loadIndex(), getDictionary(locale)]);
  const i = index.species.findIndex((s) => s.id === id);
  const prev = i > 0 ? index.species[i - 1] : null;
  const next = i >= 0 && i < index.species.length - 1 ? index.species[i + 1] : null;
  return <SpeciesDetail species={species} locale={locale} t={t} prev={prev} next={next} />;
}

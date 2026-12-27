import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hasLocale } from '@/lib/i18n/config';
import { loadSpecies } from '@/lib/data/loader';
import { Partners } from '@/components/partners/Partners';
import { offers, type Exhibit } from '@/components/partners/offers';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return { title: locale === 'zh' ? '商业合作 · 机构试点' : 'Partnerships · Pilot programs' };
}

// Don't send H3 cells or route geometry to the chart; maps open in the existing atlas.
async function sample(id: string): Promise<Exhibit> {
  const bird = await loadSpecies(id);
  if (!bird) notFound();
  const { names, illustration, audio, months } = bird;
  return { id, names, illustration, audio, months };
}

export default async function PartnersPage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(locale)) notFound();
  const [school, venue] = await Promise.all([sample('alauda-arvensis'), sample('grus-japonensis')]);
  return <Partners locale={locale} plans={offers[locale]} samples={{ school, venue }} />;
}

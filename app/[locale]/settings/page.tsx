import { ReturnLink } from '@/components/layout/Journey';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getDictionary } from '@/lib/i18n/dictionary';
import { hasLocale } from '@/lib/i18n/config';
import { SettingsForm } from '@/components/settings/SettingsForm';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(locale)) return {};
  const t = await getDictionary(locale);
  return { title: t.settings.title + ' · ' + t.common.brand };
}

export default async function SettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(locale)) notFound();
  const t = await getDictionary(locale);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-8 pb-16 space-y-8">
      <header>
        <ReturnLink locale={locale} optional/>
        <h1 className="hand text-4xl mb-2">{t.settings.title}</h1>
        <p className="text-ink-soft leading-relaxed">{t.settings.lead}</p>
      </header>
      <SettingsForm locale={locale} />
    </div>
  );
}

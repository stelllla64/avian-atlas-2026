import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hasLocale, LOCALES } from '@/lib/i18n/config';
import { fmt, getDictionary } from '@/lib/i18n/dictionary';
import { loadIndex } from '@/lib/data/loader';
import { Providers } from '@/app/[locale]/providers';
import { AskDrawer } from '@/components/chat/AskButton';
import { JourneyObserver } from '@/components/layout/Journey';
import { SiteNav } from '@/components/layout/SiteNav';
import '@/app/globals.css';
import '@/app/field.css';
import '@/app/paths.css';
import '@/app/atlas.css';
import '@/app/ink.css';
import '@/app/leaves.css';
import '@/app/chart.css';
import '@/app/travel.css';
import '@/app/chapters.css';
import '@/app/wing.css';
import { MonthFlight } from '@/components/layout/MonthFlight';

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(locale)) return {};
  const t = await getDictionary(locale);
  return {
    title: { default: t.common.brand + ' · ' + t.common.brandSub, template: '%s · ' + t.common.brand },
    description: fmt(t.home.lead, { count: (await loadIndex()).count }),
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(locale)) notFound();
  const t = await getDictionary(locale);

  return (
    <html data-scroll-behavior="smooth" lang={locale === 'zh' ? 'zh-CN' : 'en'} className="scroll-smooth">
      <body className="font-serif" data-edition="avian-wing">
        <a href="#main" className="skip-link">{t.common.skip}</a>
        <JourneyObserver locale={locale} />
        <MonthFlight />
        <SiteNav locale={locale} />
        <main id="main" className="pt-16 min-h-[calc(100dvh-4rem)]">
          <Providers>{children}<AskDrawer locale={locale}/></Providers>
        </main>
        <footer className="site-foot border-t border-line mt-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 text-xs text-ink-faint leading-relaxed">
            <p><span className="hand text-base text-ink-soft mr-2">{t.common.brand}</span>{t.common.footer}</p>
          </div>
        </footer>
      </body>
    </html>
  );
}

'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { hasLocale, DEFAULT_LOCALE } from '@/lib/i18n/config';
import { messagesFor } from '@/lib/i18n/messages';

export default function NotFound() {
  const seg = (usePathname() ?? '').split('/')[1] ?? '';
  const locale = hasLocale(seg) ? seg : DEFAULT_LOCALE;
  const t = messagesFor(locale);
  return (
    <div className="max-w-xl mx-auto px-6 py-24 text-center">
      <p className="hand text-7xl text-vermilion/80" aria-hidden="true">404</p>
      <h1 className="text-3xl font-bold mt-4">{t.common.notFound}</h1>
      <p className="text-ink-soft mt-3">{t.common.notFoundDesc}</p>
      <Link href={'/' + locale} className="inline-block mt-8 ink-border px-5 py-2 hover:bg-paper-deep transition">
        {t.common.backHome}
      </Link>
    </div>
  );
}

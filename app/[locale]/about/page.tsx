import { ReturnLink } from '@/components/layout/Journey';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadIndex } from '@/lib/data/loader';
import Link from 'next/link';
import { fmt, getDictionary } from '@/lib/i18n/dictionary';
import { LIMITS } from '@/lib/ai/rateLimit';
import { loadRagIndex } from '@/lib/rag/store';
import { hasLocale } from '@/lib/i18n/config';
import { BirdName } from '@/components/bird/BirdName';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(locale)) return {};
  const t = await getDictionary(locale);
  return { title: t.about.title + ' · ' + t.common.brand };
}

export default async function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(locale)) notFound();
  const t = await getDictionary(locale);
  const a = t.about;
  const index = await loadIndex();
  const example = index.species.find((s) => s.id === 'grus-japonensis') ?? index.species[0];
  const [before, after = ''] = a.name.split('{example}');
  const passages = await loadRagIndex()
    .then((r) => r.passages.length)
    .catch(() => 0);
  const vars = { ...LIMITS, species: index.count, passages };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-8 pb-16 space-y-8">
      <header>
        <ReturnLink locale={locale} optional/>
        <h1 className="hand text-4xl mb-2">{a.title}</h1>
        <p className="text-ink-soft leading-relaxed">{a.lead}</p>
      </header>

      <section className="paper-card p-6">
        <h2 className="hand text-2xl mb-4">{a.dataTitle}</h2>
        <ul className="space-y-3">
          {a.data.map((d) => (
            <li key={d.url}>
              <a href={d.url} target="_blank" rel="noopener noreferrer" className="font-medium text-teal underline-offset-4 hover:underline focus-ring">
                {d.name}
              </a>
              <p className="text-sm text-ink-soft">{d.desc}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="paper-card p-6">
        <h2 className="hand text-2xl mb-4">{a.methodTitle}</h2>
        <ul className="list-disc pl-5 space-y-2 text-sm leading-relaxed">
          {a.method.map((m) => <li key={m}>{m}</li>)}
        </ul>
      </section>

      <section className="paper-card p-6" id="ai">
        <h2 className="hand text-2xl mb-4">{a.aiTitle}</h2>
        <ul className="list-disc pl-5 space-y-2 text-sm leading-relaxed">
          {a.ai.map((m) => <li key={m}>{m}</li>)}
        </ul>
      </section>

      <section className="paper-card p-6" id="rag">
        <h2 className="hand text-2xl mb-4">{a.ragTitle}</h2>
        <ol className="list-decimal pl-5 space-y-2 text-sm leading-relaxed">
          {a.rag.map((m) => <li key={m}>{fmt(m, vars)}</li>)}
        </ol>
      </section>

      <section className="paper-card p-6" id="model">
        <h2 className="hand text-2xl mb-4">{a.modelTitle}</h2>
        <ul className="list-disc pl-5 space-y-2 text-sm leading-relaxed">
          {a.model.map((m) => <li key={m}>{m}</li>)}
        </ul>
        <p className="mt-4 text-sm">
          <Link href={'/' + locale + '/settings'} className="font-medium text-teal underline-offset-4 hover:underline focus-ring">
            {t.settings.title} →
          </Link>
        </p>
      </section>

      <section className="paper-card p-6" id="safety">
        <h2 className="hand text-2xl mb-4">{a.safetyTitle}</h2>
        <ul className="list-disc pl-5 space-y-2 text-sm leading-relaxed">
          {a.safety.map((m) => <li key={m}>{fmt(m, vars)}</li>)}
        </ul>
      </section>

      <section className="paper-card p-6" id="mcp">
        <h2 className="hand text-2xl mb-4">{a.mcpTitle}</h2>
        <p className="text-sm leading-relaxed">{a.mcp}</p>
      </section>

      <section className="paper-card p-6">
        <h2 className="hand text-2xl mb-4">{a.nameTitle}</h2>
        <p className="text-sm leading-relaxed">
          {before}
          {example && <BirdName names={example.names} locale={locale} />}
          {after}
        </p>
      </section>

      <section className="paper-card p-6">
        <h2 className="hand text-2xl mb-4">{a.stackTitle}</h2>
        <p className="text-sm text-ink-soft">{a.stack}</p>
      </section>

      <p className="text-xs text-ink-faint">{a.disclaimer}</p>
    </div>
  );
}

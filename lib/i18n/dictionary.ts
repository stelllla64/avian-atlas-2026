import type { Audio, Locale } from '@/lib/data/schema';
import zhMessages from '@/messages/zh.json';

export type MessageDict = typeof zhMessages;

export async function getDictionary(locale: Locale): Promise<MessageDict> {
  const mod = locale === 'zh' ? await import('@/messages/zh.json') : await import('@/messages/en.json');
  return (mod.default ?? mod) as MessageDict;
}

/** 把 "{count} 种" 这类模板中的占位符替换为值 */
export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** 依据单条录音的来源页署名，避免给替换录音套用旧平台名称。 */
export function audioCredit(template: string, clip: Audio, locale: Locale): string {
  const host = new URL(clip.source).hostname.replace(/^www\./, '');
  const source = host === 'xeno-canto.org' ? 'Xeno-canto'
    : host === 'commons.wikimedia.org' ? (locale === 'zh' ? '维基共享资源' : 'Wikimedia Commons') : host;
  return fmt(template, { author: clip.author, license: clip.license, source });
}

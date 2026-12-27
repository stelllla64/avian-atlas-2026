import zh from '@/messages/zh.json';
import en from '@/messages/en.json';
import type { Locale } from '@/lib/data/schema';
import type { MessageDict } from './dictionary';

const MESSAGES: Record<Locale, MessageDict> = { zh, en: en as MessageDict };

/** 客户端组件同步获取文案 */
export function messagesFor(locale: Locale): MessageDict {
  return MESSAGES[locale];
}

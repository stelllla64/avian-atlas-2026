'use client';
import type { IndexEntry } from '@/lib/data/schema';
import type { Locale } from '@/lib/data/schema';

interface BirdNameProps {
  names: IndexEntry['names'];
  locale: Locale;
}

/** 唯一允许渲染鸟名的组件：显示本地化名称 + 斜体拉丁名 */
export function BirdName({ names, locale }: BirdNameProps) {
  const displayName = locale === 'zh' ? names.zh : names.en;
  return (
    <span className="bird-name">
      {displayName}{' '}
      <i lang="la" className="bird-latin">
        {names.la}
      </i>
    </span>
  );
}

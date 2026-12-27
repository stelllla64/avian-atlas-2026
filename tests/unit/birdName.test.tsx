import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { BirdName } from '@/components/bird/BirdName';
import { birdNameText } from '@/lib/i18n/birdName';
import type { IndexEntry } from '@/lib/data/schema';

const mockNames: IndexEntry['names'] = {
  zh: '朱鹮',
  en: 'Crested Ibis',
  la: 'Nipponia nippon',
};

describe('BirdName 组件', () => {
  afterEach(() => {
    cleanup();
  });

  it('中文模式：显示中文名 + 斜体拉丁名', () => {
    render(<BirdName names={mockNames} locale="zh" />);
    const latin = screen.getByText('Nipponia nippon');
    expect(screen.getByText('朱鹮')).toBeInTheDocument();
    expect(latin).toBeInTheDocument();
    expect(latin.tagName).toBe('I');
    expect(latin).toHaveAttribute('lang', 'la');
    expect(latin).toHaveClass('bird-latin');
  });

  it('英文模式：显示英文名 + 斜体拉丁名', () => {
    render(<BirdName names={mockNames} locale="en" />);
    const latin = screen.getByText('Nipponia nippon');
    expect(screen.getByText('Crested Ibis')).toBeInTheDocument();
    expect(latin).toBeInTheDocument();
    expect(latin.tagName).toBe('I');
  });
});

describe('birdNameText 函数', () => {
  it('中文模式返回 "朱鹮 Nipponia nippon"', () => {
    expect(birdNameText(mockNames, 'zh')).toBe('朱鹮 Nipponia nippon');
  });

  it('英文模式返回 "Crested Ibis Nipponia nippon"', () => {
    expect(birdNameText(mockNames, 'en')).toBe('Crested Ibis Nipponia nippon');
  });
});

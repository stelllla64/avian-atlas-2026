import { describe, it, expect } from 'vitest';
import { hasLocale, pickLocale, switchLocalePath } from '@/lib/i18n/config';

describe('hasLocale', () => {
  it('zh 和 en 为有效 locale', () => {
    expect(hasLocale('zh')).toBe(true);
    expect(hasLocale('en')).toBe(true);
  });

  it('其他值无效', () => {
    expect(hasLocale('fr')).toBe(false);
    expect(hasLocale('')).toBe(false);
  });
});

describe('pickLocale', () => {
  it('无 Accept-Language 时返回默认 zh', () => {
    expect(pickLocale(null)).toBe('zh');
    expect(pickLocale(undefined)).toBe('zh');
    expect(pickLocale('')).toBe('zh');
  });

  it('首选中文时返回 zh', () => {
    expect(pickLocale('zh-CN,en;q=0.9')).toBe('zh');
    expect(pickLocale('zh-TW,en-US;q=0.8')).toBe('zh');
  });

  it('首选英文时返回 en', () => {
    expect(pickLocale('en-US,zh-CN;q=0.5')).toBe('en');
    expect(pickLocale('en-GB')).toBe('en');
  });

  it('无 zh 和 en 时返回 zh', () => {
    expect(pickLocale('fr-FR,de-DE')).toBe('zh');
  });
});

describe('switchLocalePath', () => {
  it('替换已有的 locale 段', () => {
    expect(switchLocalePath('/zh/atlas', 'en')).toBe('/en/atlas');
    expect(switchLocalePath('/en/species/123', 'zh')).toBe('/zh/species/123');
  });

  it('无 locale 段时插入', () => {
    expect(switchLocalePath('/atlas', 'zh')).toBe('/zh/atlas');
    expect(switchLocalePath('/', 'en')).toBe('/en/');
  });

  it('路径为空时返回 /locale', () => {
    expect(switchLocalePath('', 'zh')).toBe('/zh');
  });
});

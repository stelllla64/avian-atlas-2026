
'use client';
import { useMemo, useState } from 'react';
import { useFilterStore } from '@/stores/filterStore';
import { IUCN_CODES, REALMS, type IndexEntry, type Locale } from '@/lib/data/schema';
import { IUCN_LABELS, REALM_LABELS } from '@/lib/data/labels';
import { messagesFor } from '@/lib/i18n/messages';
import { Chip } from '@/components/ui/Chip';
import { Button } from '@/components/ui/Button';

interface FilterPanelProps {
  locale: Locale;
  allSpecies: IndexEntry[];
}

const FAMILY_PREVIEW = 10;

export function FilterPanel({ locale, allSpecies }: FilterPanelProps) {
  const t = messagesFor(locale);
  const iucn = useFilterStore((s) => s.iucn);
  const realms = useFilterStore((s) => s.realms);
  const families = useFilterStore((s) => s.families);
  const migratory = useFilterStore((s) => s.migratory);
  const keyword = useFilterStore((s) => s.keyword);
  const toggleIucn = useFilterStore((s) => s.toggleIucn);
  const toggleRealm = useFilterStore((s) => s.toggleRealm);
  const toggleFamily = useFilterStore((s) => s.toggleFamily);
  const setMigratory = useFilterStore((s) => s.setMigratory);
  const setKeyword = useFilterStore((s) => s.setKeyword);
  const reset = useFilterStore((s) => s.reset);
  const [showAllFamilies, setShowAllFamilies] = useState(false);

  /** 只列出数据中实际出现的保护等级，按 IUCN 顺序排列 */
  const iucnCodes = useMemo(() => {
    const present = new Set(allSpecies.map((s) => s.iucn));
    return IUCN_CODES.filter((c) => present.has(c));
  }, [allSpecies]);

  /** 科：按物种数降序 */
  const familyList = useMemo(() => {
    const map = new Map<string, { key: string; label: string; latin: string; count: number }>();
    for (const s of allSpecies) {
      const key = s.family.zh;
      const cur = map.get(key);
      if (cur) cur.count += 1;
      else map.set(key, { key, label: locale === 'zh' ? s.family.zh : s.family.en, latin: s.family.la, count: 1 });
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.latin.localeCompare(b.latin));
  }, [allSpecies, locale]);

  const visibleFamilies = showAllFamilies
    ? familyList
    : familyList.filter((f, i) => i < FAMILY_PREVIEW || families.includes(f.key));

  const active = iucn.length + realms.length + families.length + (migratory === null ? 0 : 1) + (keyword ? 1 : 0) > 0;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="hand text-xl">{t.filter.title}</h2>
        {active && (
          <button type="button" onClick={reset} className="text-sm text-vermilion hover:underline focus-ring rounded">
            {t.filter.reset}
          </button>
        )}
      </div>

      <label className="block">
        <span className="text-sm font-bold text-ink-soft">{t.filter.keyword}</span>
        <input
          type="search"
          placeholder={t.filter.keywordPh}
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          className="mt-1.5 w-full px-3 py-2 bg-paper-light border border-line rounded-lg text-sm focus-ring"
        />
      </label>

      <fieldset>
        <legend className="text-sm font-bold mb-2 text-ink-soft">{t.filter.iucn}</legend>
        <div className="flex flex-wrap gap-2">
          {iucnCodes.map((code) => (
            <Chip key={code} active={iucn.includes(code)} onClick={() => toggleIucn(code)} color={IUCN_LABELS[code].color}>
              {IUCN_LABELS[code][locale]}
            </Chip>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-bold mb-2 text-ink-soft">{t.filter.realm}</legend>
        <div className="flex flex-wrap gap-2">
          {REALMS.map((code) => (
            <Chip key={code} active={realms.includes(code)} onClick={() => toggleRealm(code)}>
              {REALM_LABELS[code][locale]}
            </Chip>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-bold mb-2 text-ink-soft">{t.filter.migratory}</legend>
        <div className="flex flex-wrap gap-2">
          <Chip active={migratory === null} onClick={() => setMigratory(null)}>{t.filter.migratoryAll}</Chip>
          <Chip active={migratory === true} onClick={() => setMigratory(true)}>{t.filter.migratoryYes}</Chip>
          <Chip active={migratory === false} onClick={() => setMigratory(false)}>{t.filter.migratoryNo}</Chip>
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-bold mb-2 text-ink-soft">{t.filter.family}</legend>
        <div className="flex flex-wrap gap-2">
          {visibleFamilies.map((f) => (
            <Chip key={f.key} active={families.includes(f.key)} onClick={() => toggleFamily(f.key)}>
              {f.label} <span className="text-xs opacity-70">{f.count}</span>
            </Chip>
          ))}
        </div>
        {familyList.length > FAMILY_PREVIEW && (
          <Button variant="ghost" size="sm" className="mt-2" onClick={() => setShowAllFamilies((v) => !v)} aria-expanded={showAllFamilies}>
            {showAllFamilies ? t.filter.familyLess : t.filter.familyMore + ' (' + familyList.length + ')'}
          </Button>
        )}
      </fieldset>
    </div>
  );
}

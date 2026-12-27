import { tool } from 'ai';
import { z } from 'zod';
import type { IndexEntry, Locale } from '@/lib/data/schema';
import { ACTION_ARGS, CriteriaSchema, querySpecies, type SpeciesLoader } from '@/lib/data/search';
import { birdNameText } from '@/lib/i18n/birdName';
import { CitationBook, hybridSearch, type RetrievalMode } from '@/lib/rag/retrieve';
import { loadRagIndex } from '@/lib/rag/store';

/** 模型可以调用的工具：两个查资料的工具会返回带编号的段落，七个地图工具只登记动作，由浏览器执行 */

export interface ToolContext {
  entries: IndexEntry[];
  locale: Locale;
  loadSpecies: SpeciesLoader;
  book: CitationBook;
  /** 每次工具调用的结果摘要，按调用 id 存放，用于过程显示 */
  summaries: Map<string, string>;
  /** 记录实际用到的检索方式 */
  retrieval: { mode?: RetrievalMode };
}

function brief(e: IndexEntry, locale: Locale) {
  return {
    id: e.id,
    name: birdNameText(e.names, locale),
    family: e.family[locale],
    iucn: e.iucn,
    realms: e.realms,
    migratory: e.migratory,
    sizeCm: e.sizeCm,
    habitat: e.habitat,
    diet: e.diet,
    centroid: e.centroid,
  };
}

const idOf = (o: unknown) => (o as { toolCallId?: string } | undefined)?.toolCallId ?? '';

export function buildTools(ctx: ToolContext) {
  const { entries, locale, book, summaries } = ctx;
  const zh = locale === 'zh';
  const known = new Set(entries.map((e) => e.id));
  const ok = async () => ({ ok: true });
  const note = (o: unknown, text: string) => summaries.set(idOf(o), text);

  return {
    searchSpecies: tool({
      description:
        'Search the atlas by structured conditions: keyword (part of a Chinese, English or Latin name), IUCN status, realm, habitat, diet, family (Chinese family name), migratory flag, or sort by size. Returns matching species with ids.',
      inputSchema: CriteriaSchema,
      execute: async (c, o) => {
        const all = querySpecies(entries, c);
        note(o, zh ? `找到 ${all.length} 种` : `${all.length} found`);
        return { total: all.length, species: all.slice(0, 12).map((e) => brief(e, locale)) };
      },
    }),
    getSpecies: tool({
      description:
        'Get the fact sheet of one species by id: numbered reference passages (profile, migration routes, monthly records, introduction) plus route waypoints. Cite the passages with their [n] numbers.',
      inputSchema: z.object({ id: z.string() }),
      execute: async ({ id }, o) => {
        const sp = known.has(id) ? await ctx.loadSpecies(id) : null;
        if (!sp) {
          note(o, zh ? '图鉴中没有这个物种' : 'not in the atlas');
          return { error: 'not found' };
        }
        const routes = sp.migration?.routes.map((r) => ({ flyway: r.flyway[locale], primary: r.primary, waypoints: r.route })) ?? null;
        try {
          const index = await loadRagIndex();
          const own = (index.bySpecies.get(id) ?? []).map((i) => index.passages[i]).filter((p) => p.lang === locale);
          const picked = [...own.filter((p) => p.kind !== 'intro'), ...own.filter((p) => p.kind === 'intro').slice(0, 2)];
          const passages = picked.map((p) => ({ ref: book.add(p).n, kind: p.kind, text: p.text }));
          note(o, zh ? `读取 ${passages.length} 段资料` : `${passages.length} passages`);
          return { id, name: birdNameText(sp.names, locale), passages, routes };
        } catch {
          note(o, zh ? '读取简介' : 'description loaded');
          return { id, name: birdNameText(sp.names, locale), description: sp.description[locale], routes };
        }
      },
    }),
    searchKnowledge: tool({
      description:
        'Retrieve reference passages from the atlas knowledge base (species introductions, profiles, migration routes) by meaning and keywords. Use it for descriptive questions: appearance, behaviour, culture, why a bird is threatened, which bird matches a description. Optionally restrict to species ids. Each passage has a ref number to cite as [n].',
      inputSchema: z.object({ query: z.string().min(2).max(200), speciesIds: z.array(z.string()).max(6).optional() }),
      execute: async ({ query, speciesIds }, o) => {
        try {
          const ids = speciesIds?.filter((i) => known.has(i));
          const res = await hybridSearch(query, { locale, speciesIds: ids?.length ? ids : undefined, k: 6 });
          ctx.retrieval.mode = res.mode;
          note(o, zh ? `找到 ${res.hits.length} 段相关资料` : `${res.hits.length} passages`);
          return {
            passages: res.hits.map((h) => ({ ref: book.add(h.passage).n, speciesId: h.passage.speciesId, species: h.passage.title, text: h.passage.text })),
          };
        } catch {
          note(o, zh ? '资料库暂不可用' : 'knowledge base unavailable');
          return { error: 'knowledge base unavailable' };
        }
      },
    }),
    highlightSpecies: tool({ description: 'Highlight a species range on the map.', inputSchema: ACTION_ARGS.highlightSpecies, execute: ok }),
    flyTo: tool({ description: 'Move the map to a location (lat, lng, optional zoom 1-8).', inputSchema: ACTION_ARGS.flyTo, execute: ok }),
    playMigration: tool({ description: 'Play the migration animation of a migratory species.', inputSchema: ACTION_ARGS.playMigration, execute: ok }),
    setFilter: tool({ description: 'Set atlas filters. families uses Chinese family names.', inputSchema: ACTION_ARGS.setFilter, execute: ok }),
    openSpecies: tool({ description: 'Suggest opening a species page.', inputSchema: ACTION_ARGS.openSpecies, execute: ok }),
    switchView: tool({ description: 'Switch the map between 2D and 3D globe.', inputSchema: ACTION_ARGS.switchView, execute: ok }),
    compareSpecies: tool({ description: 'Show 2-4 species side by side.', inputSchema: ACTION_ARGS.compareSpecies, execute: ok }),
  };
}

export type AtlasTools = ReturnType<typeof buildTools>;

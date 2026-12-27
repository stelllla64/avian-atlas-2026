import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { readIndex, readSpecies } from '@/lib/data/fsLoader';
import { DIET_LABELS, HABITAT_LABELS, IUCN_LABELS, REALM_LABELS } from '@/lib/data/labels';
import type { IndexEntry, Locale, Species } from '@/lib/data/schema';
import { CriteriaSchema, querySpecies } from '@/lib/data/search';
import { birdNameText } from '@/lib/i18n/birdName';
import { hybridSearch } from '@/lib/rag/retrieve';
import { loadRagIndex } from '@/lib/rag/store';

/**
 * 羽迹 MCP 服务：把图鉴的检索能力提供给支持 MCP 的 AI 客户端（Claude Desktop、Cursor 等）。
 * 全部是只读工具，只读取本项目自带的数据文件，不调用任何大模型，也不需要密钥。
 */

export const MCP_NAME = 'avian-atlas';
export const MCP_VERSION = '1.0.0';

const SPECIES_ID = z
  .string()
  .regex(/^[a-z]+(-[a-z]+)+$/)
  .describe('Species id in the atlas: the Latin name in lower case joined by hyphens, e.g. "grus-japonensis". Get ids from search_species.');
const LOCALE = z.enum(['zh', 'en']).default('zh').describe('Language of names and text in the result: zh (Simplified Chinese) or en.');

const json = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] });
const fail = (message: string) => ({ content: [{ type: 'text' as const, text: message }], isError: true });
const notFound = (id: string) => fail('Species "' + id + '" is not in the atlas. Use search_species to find valid ids.');

function pageUrl(id: string, locale: Locale): string | undefined {
  const site = (process.env.AVIAN_SITE_URL ?? '').replace(/\/+$/, '');
  return site ? site + '/' + locale + '/species/' + id : undefined;
}

function brief(e: IndexEntry, locale: Locale) {
  return {
    id: e.id,
    name: birdNameText(e.names, locale),
    family: e.family[locale],
    iucn: e.iucn,
    iucnLabel: IUCN_LABELS[e.iucn][locale],
    sizeCm: e.sizeCm,
    realms: e.realms.map((r) => REALM_LABELS[r][locale]),
    habitat: e.habitat.map((h) => HABITAT_LABELS[h][locale]),
    diet: e.diet.map((d) => DIET_LABELS[d][locale]),
    migratory: e.migratory,
    countryCount: e.countries.length,
    centroid: { lat: e.centroid[0], lng: e.centroid[1] },
  };
}

function sheet(sp: Species, locale: Locale) {
  return {
    ...brief(sp, locale),
    order: sp.order[locale],
    countries: sp.countries,
    occurrenceRecords: sp.occurrences,
    description: sp.description[locale],
    hasMigrationRoute: Boolean(sp.migration?.routes.length),
    hasCallRecording: Boolean(sp.audio),
    sources: { wikipedia: sp.wiki[locale], gbif: 'https://www.gbif.org/species/' + sp.gbifKey, iucn: sp.iucnSource.url },
    page: pageUrl(sp.id, locale),
  };
}

const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;

export function createAtlasServer(): McpServer {
  const server = new McpServer(
    { name: MCP_NAME, version: MCP_VERSION, title: 'AvianAtlas 羽迹鸟类分布图鉴' },
    {
      instructions:
        'Read-only access to the AvianAtlas bird distribution atlas. Start with search_species to get species ids, then use get_species, get_migration_route or compare_species. Use search_passages for descriptive questions (appearance, behaviour, culture, threats); every passage carries a source you should cite. Data comes from GBIF, the IUCN Red List and Wikipedia; migration routes are indicative only.',
    },
  );

  server.registerTool(
    'search_species',
    {
      title: '按条件搜索物种',
      description:
        'Search the atlas by structured conditions. All conditions are optional and combined with AND. keyword matches part of a Chinese, English or Latin name of the species, family or order. families takes Chinese family names. Returns matching species with their ids.',
      inputSchema: {
        ...CriteriaSchema.shape,
        limit: z.number().int().min(1).max(50).default(12).describe('Maximum number of species to return.'),
        locale: LOCALE,
      },
      annotations: READ_ONLY,
    },
    async ({ limit, locale, ...criteria }) => {
      const { species } = await readIndex();
      const all = querySpecies(species, criteria);
      return json({ total: all.length, returned: Math.min(all.length, limit), species: all.slice(0, limit).map((e) => brief(e, locale)) });
    },
  );

  server.registerTool(
    'get_species',
    {
      title: '读取物种资料卡',
      description: 'Get the fact sheet of one species: taxonomy, IUCN status, size, habitat, diet, countries, Wikipedia introduction and source links.',
      inputSchema: { id: SPECIES_ID, locale: LOCALE },
      annotations: READ_ONLY,
    },
    async ({ id, locale }) => {
      const sp = await readSpecies(id);
      return sp ? json(sheet(sp, locale)) : notFound(id);
    },
  );

  server.registerTool(
    'search_passages',
    {
      title: '检索资料段落',
      description:
        'Retrieve reference passages from the atlas knowledge base by meaning and keywords (hybrid BM25 + vector search). Use for descriptive questions such as "which bird has a red crown" or "why is the hooded vulture threatened". Each passage has a stable id and a source to cite.',
      inputSchema: {
        query: z.string().min(2).max(200).describe('Question or keywords, in Chinese or English.'),
        speciesIds: z.array(SPECIES_ID).max(6).optional().describe('Only search passages of these species.'),
        k: z.number().int().min(1).max(10).default(5).describe('Number of passages to return.'),
        locale: LOCALE,
      },
      annotations: READ_ONLY,
    },
    async ({ query, speciesIds, k, locale }) => {
      try {
        const res = await hybridSearch(query, { locale, speciesIds: speciesIds?.length ? speciesIds : undefined, k });
        return json({
          retrieval: res.mode,
          passages: res.hits.map((h) => ({
            id: h.passage.id,
            speciesId: h.passage.speciesId,
            species: h.passage.title,
            kind: h.passage.kind,
            lang: h.passage.lang,
            text: h.passage.text,
            source: h.passage.source,
          })),
        });
      } catch {
        return fail('The knowledge base index is missing. Run "pnpm rag:build" in the project to generate it.');
      }
    },
  );

  server.registerTool(
    'get_migration_route',
    {
      title: '读取迁徙航线',
      description:
        'Get the migration routes of a species (waypoints with month, latitude and longitude, and the basis of each route) plus observation counts per month. Routes are compiled for illustration and are indicative only.',
      inputSchema: { id: SPECIES_ID, locale: LOCALE },
      annotations: READ_ONLY,
    },
    async ({ id, locale }) => {
      const sp = await readSpecies(id);
      if (!sp) return notFound(id);
      return json({
        id: sp.id,
        name: birdNameText(sp.names, locale),
        migratory: sp.migratory,
        routes:
          sp.migration?.routes.map((r) => ({
            flyway: r.flyway[locale],
            primary: r.primary,
            inferred: Boolean(r.inferred),
            basis: r.source,
            waypoints: r.route,
          })) ?? [],
        observationsByMonth: Object.fromEntries(sp.months.map((n, i) => [String(i + 1), n])),
        note: sp.migration ? undefined : sp.migratory ? 'Migratory, but the atlas has no route for this species.' : 'Resident species: no migration route.',
      });
    },
  );

  server.registerTool(
    'compare_species',
    {
      title: '对比物种',
      description: 'Compare 2 to 4 species side by side: size, IUCN status, realms, habitat, diet and whether they migrate.',
      inputSchema: { ids: z.array(SPECIES_ID).min(2).max(4), locale: LOCALE },
      annotations: READ_ONLY,
    },
    async ({ ids, locale }) => {
      const { species } = await readIndex();
      const byId = new Map(species.map((e) => [e.id, e]));
      const missing = ids.filter((i) => !byId.has(i));
      if (missing.length) return fail('Not in the atlas: ' + missing.join(', ') + '. Use search_species to find valid ids.');
      const rows = ids.map((i) => brief(byId.get(i)!, locale));
      const largest = [...rows].sort((a, b) => b.sizeCm - a.sizeCm)[0];
      return json({ species: rows, largest: largest.id });
    },
  );

  server.registerResource(
    'overview',
    'avian-atlas://overview',
    { title: '图鉴概览', description: 'Species counts by IUCN status and realm, knowledge base size and data sources.', mimeType: 'application/json' },
    async (uri) => {
      const index = await readIndex();
      const count = (keys: (e: IndexEntry) => string[]) =>
        index.species.reduce<Record<string, number>>((acc, e) => {
          for (const k of keys(e)) acc[k] = (acc[k] ?? 0) + 1;
          return acc;
        }, {});
      const rag = await loadRagIndex()
        .then((r) => ({ passages: r.passages.length, vectors: Boolean(r.vectors), embeddingModel: r.meta.model }))
        .catch(() => null);
      const overview = {
        species: index.count,
        dataVersion: index.version,
        byIucn: count((e) => [e.iucn]),
        byRealm: count((e) => e.realms),
        migratory: index.species.filter((e) => e.migratory).length,
        knowledgeBase: rag,
        sources: ['GBIF (occurrences, taxonomy)', 'IUCN Red List via GBIF (status)', 'Wikipedia / Wikidata (introductions)', 'Wikimedia Commons (photos, recordings)', 'Xeno-canto (recordings)'],
      };
      return { contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(overview, null, 2) }] };
    },
  );

  return server;
}

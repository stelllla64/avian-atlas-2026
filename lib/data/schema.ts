import { z } from "zod";

export const LOCALES = ["zh", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const IUCN_CODES = ["LC", "NT", "VU", "EN", "CR", "EW", "EX", "DD", "NE"] as const;
export type IucnCode = (typeof IUCN_CODES)[number];

export const REALMS = ["PA", "NA", "NT", "AT", "IM", "AU", "OC", "AN"] as const;
export type Realm = (typeof REALMS)[number];

export const HABITATS = [
  "urban", "farmland", "forest", "mountain", "tundra", "wetland", "shrub",
  "grassland", "desert", "savanna", "river", "lake", "coast", "ocean",
] as const;
export const DIETS = [
  "seeds", "insects", "omnivore", "invertebrates", "fruit", "nectar", "fish", "plants", "vertebrates",
] as const;

const tri = z.object({ zh: z.string().min(1), en: z.string().min(1), la: z.string().min(1) });
const bi = z.object({ zh: z.string().min(1), en: z.string().min(1) });

export const PhotoSchema = z.object({
  url: z.url(),
  thumb: z.url(),
  author: z.string(),
  license: z.string(),
  source: z.url(),
});

export const AudioSchema = z.object({
  kind: z.enum(["call", "mimic"]).optional(),
  src: z.string().startsWith("/audio/"),
  author: z.string(),
  license: z.string(),
  source: z.url(),
});
export type Audio = z.infer<typeof AudioSchema>;

export const WaypointSchema = z.object({ lat: z.number(), lng: z.number(), month: z.number().int().min(1).max(12) });

/** 列表页 / 地图用的精简索引条目 */
export const IndexEntrySchema = z.object({
  id: z.string().regex(/^[a-z]+(-[a-z]+)+$/),
  names: tri,
  order: tri,
  family: tri,
  iucn: z.enum(IUCN_CODES),
  realms: z.array(z.enum(REALMS)).min(1),
  migratory: z.boolean(),
  featured: z.boolean(),
  sizeCm: z.number().positive(),
  habitat: z.array(z.enum(HABITATS)).min(1),
  diet: z.array(z.enum(DIETS)).min(1),
  countries: z.array(z.string().length(2)),
  cellCount: z.number().int().min(1),
  centroid: z.tuple([z.number(), z.number()]),
  thumb: z.string().nullable(),
  illustration: z.string().nullable(),
  /** 36×18 等距栅格（每格 10°）位图，十六进制编码，用于卡片迷你分布图 */
  mini: z.string().regex(/^[0-9a-f]{162}$/),
});
export type IndexEntry = z.infer<typeof IndexEntrySchema>;

export const SpeciesSchema = IndexEntrySchema.extend({
  gbifKey: z.number().int(),
  occurrences: z.number().int(),
  iucnSource: z.object({ name: z.string(), year: z.number().int(), url: z.url() }),
  description: bi,
  wiki: z.object({ zh: z.url().nullable(), en: z.url().nullable() }),
  wikidata: z.string().nullable(),
  photo: PhotoSchema.nullable(),
  /** 鸟鸣录音（维基共享资源或 Xeno-canto，具体许可见每条记录） */
  audio: AudioSchema.nullable().optional(),
  /** H3 res3 单元及相对强度 0-1 */
  distribution: z.array(z.tuple([z.string(), z.number().min(0).max(1)])).min(1),
  /** 迁徙物种：每月 H3 res2 单元 */
  monthly: z.record(z.string(), z.array(z.tuple([z.string(), z.number()]))).optional(),
  months: z.array(z.number().int().min(0)).length(12),
  migration: z
    .object({
      routes: z
        .array(
          z.object({
            id: z.string(),
            flyway: bi,
            primary: z.boolean(),
            route: z.array(WaypointSchema).min(2),
            source: z.string(),
            inferred: z.boolean().optional(),
          }),
        )
        .min(1),
    })
    .optional(),
});
export type Species = z.infer<typeof SpeciesSchema>;
export type MigrationRoute = NonNullable<Species['migration']>['routes'][number];

/** 主路线：标记为 primary 的那条，缺省取第一条 */
export function primaryRoute(sp: Pick<Species, 'migration'> | null | undefined): MigrationRoute | undefined {
  const rs = sp?.migration?.routes;
  return rs?.find((r) => r.primary) ?? rs?.[0];
}

export const IndexSchema = z.object({
  version: z.string(),
  generatedAt: z.string(),
  count: z.number().int(),
  species: z.array(IndexEntrySchema),
});
export type AtlasIndex = z.infer<typeof IndexSchema>;

export const MINI_COLS = 36;
export const MINI_ROWS = 18;

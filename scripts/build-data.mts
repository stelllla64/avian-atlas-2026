/**
 * 合并物种清单、GBIF 分布、维基简介与人工补充数据，生成前端静态数据：
 *   public/data/index.json          精简索引（列表、地图、筛选）
 *   public/data/species/{id}.json   单物种详情
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { cellToLatLng } from "h3-js";
import * as OpenCC from "opencc-js";
import { readSpeciesList, toId } from "./lib/psv.mts";
import { IUCN_OVERRIDES, ZH_FALLBACK, MIGRATION_ROUTES, type Route } from "./lib/curated.mts";
import { ORDERS, FAMILIES } from "../lib/data/taxa.ts";
import { IndexSchema, SpeciesSchema, type IndexEntry, type Species } from "../lib/data/schema.ts";

const t2s = OpenCC.Converter({ from: "tw", to: "cn" });
const OUT = "public/data";
const round = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

interface Gbif {
  la: string; gbifKey: number; order: string; family: string; iucn: string | null;
  occurrences: number; months: Record<string, number>; countries: Record<string, number>;
  cells: [string, number][]; monthly?: Record<string, [string, number][]>;
}
interface Wiki {
  la: string; wikidata: string | null;
  en: { title: string; extract: string; url: string } | null;
  zh: { title: string; extract: string; url: string } | null;
  photo: { url: string; thumb: string; author: string; license: string; source: string } | null;
}

function centroid(cells: [string, number][]): [number, number] {
  let wsum = 0, lat = 0, sx = 0, sy = 0;
  for (const [h, c] of cells) {
    const [la, lo] = cellToLatLng(h);
    const w = Math.log1p(c);
    wsum += w; lat += la * w;
    sx += Math.cos((lo * Math.PI) / 180) * w;
    sy += Math.sin((lo * Math.PI) / 180) * w;
  }
  return [round(lat / wsum, 2), round((Math.atan2(sy, sx) * 180) / Math.PI, 2)];
}


/** 经度分带：美洲 / 欧非 / 亚澳，各自独立推断迁徙路线 */
const BANDS = [
  { id: "americas", test: (lng: number) => lng < -30, flyway: { zh: "美洲通道", en: "Americas flyway" } },
  { id: "afroeurasia", test: (lng: number) => lng >= -30 && lng <= 60, flyway: { zh: "欧非通道", en: "Europe–Africa flyway" } },
  { id: "eastasia", test: (lng: number) => lng > 60, flyway: { zh: "东亚—澳大利西亚通道", en: "East Asia–Australasia flyway" } },
];
/** 月序：繁殖期（7 月）→ 秋迁 → 越冬（1 月）→ 春迁 → 回到繁殖地 */
const CYCLE = [7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6];

function inferRoutes(monthly: Gbif["monthly"]): Route[] {
  if (!monthly) return [];
  const out: (Route & { weight: number })[] = [];
  for (const band of BANDS) {
    const pts: { lat: number; lng: number; month: number }[] = [];
    let weight = 0;
    for (const m of CYCLE) {
      const cells = (monthly[String(m)] ?? [])
        .map(([h, c]) => { const [la, lo] = cellToLatLng(h); return { la, lo, c }; })
        .filter((x) => band.test(x.lo));
      if (cells.length < 5) continue;
      const mx = Math.log1p(Math.max(...cells.map((x) => x.c)));
      let ws = 0, la = 0, lo = 0;
      for (const x of cells) {
        const w = Math.log1p(x.c) / mx;
        if (w < 0.2) continue;
        ws += w; la += x.la * w; lo += x.lo * w;
      }
      if (!ws) continue;
      weight += cells.reduce((a, x) => a + x.c, 0);
      pts.push({ lat: round(la / ws, 1), lng: round(lo / ws, 1), month: m });
    }
    if (pts.length < 8) continue;
    const lats = pts.map((p) => p.lat);
    if (Math.max(...lats) - Math.min(...lats) < 8) continue;
    out.push({
      id: band.id, flyway: band.flyway, primary: false, weight,
      route: [...pts, { ...pts[0] }],
      source: "依据 GBIF 逐月记录与国际迁徙通道推断（逐月加权中心，仅作示意）",
    });
  }
  out.sort((a, b) => b.weight - a.weight);
  // 记录量不到全部分带 15% 的分带多为迷鸟或引种个体，不单独成线
  const total = out.reduce((a, r) => a + r.weight, 0);
  return out.filter((r) => r.weight >= total * 0.15).map(({ id, flyway, route, source }, i) => ({
    id, flyway, primary: i === 0, route, source, inferred: true,
  }));
}

/** 把 H3 单元投到 36×18 栅格（10°），按行优先编码为 162 位十六进制 */
function miniGrid(cells: [string, number][]): string {
  const bits = new Uint8Array(36 * 18);
  for (const [h] of cells) {
    const [la, lo] = cellToLatLng(h);
    const c = Math.min(35, Math.floor((lo + 180) / 10));
    const r = Math.min(17, Math.floor((90 - la) / 10));
    bits[r * 36 + c] = 1;
  }
  let hex = "";
  for (let i = 0; i < bits.length; i += 4) hex += ((bits[i] << 3) | (bits[i + 1] << 2) | (bits[i + 2] << 1) | bits[i + 3]).toString(16);
  return hex;
}

/** 去掉占总记录 0.1% 以下且少于 5 条的国家（多为误鉴定或笼养逃逸记录） */
function mainCountries(rec: Record<string, number>): string[] {
  const e = Object.entries(rec).filter(([k]) => /^[A-Z]{2}$/.test(k));
  const total = e.reduce((s, [, v]) => s + v, 0);
  return e.filter(([, v]) => v >= 5 || v >= total * 0.001).filter(([, v]) => v >= total * 0.0005).sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

const clean = (s: string) => s.replace(/\r/g, "").replace(/\n{2,}/g, "\n").replace(/[ \t]+\n/g, "\n").trim();

function migrationOf(la: string, migratory: boolean, monthly: Gbif["monthly"]) {
  if (MIGRATION_ROUTES[la]) return { routes: MIGRATION_ROUTES[la] };
  if (!migratory) return undefined;
  const routes = inferRoutes(monthly);
  return routes.length ? { routes } : undefined;
}

const rows = readSpeciesList();
let curatedN = 0, inferredN = 0, routeN = 0;
const errors: string[] = [];
const index: IndexEntry[] = [];
if (existsSync(OUT + "/species")) rmSync(OUT + "/species", { recursive: true });
mkdirSync(OUT + "/species", { recursive: true });

for (const row of rows) {
  const id = toId(row.la);
  const g: Gbif = JSON.parse(readFileSync(`data/gbif/${id}.json`, "utf8"));
  const w: Wiki = JSON.parse(readFileSync(`data/wiki/${id}.json`, "utf8"));
  const order = ORDERS[g.order], family = FAMILIES[g.family];
  if (!order) { errors.push(`${row.la}: 缺目 ${g.order}`); continue; }
  if (!family) { errors.push(`${row.la}: 缺科 ${g.family}`); continue; }
  if (!g.cells?.length) { errors.push(`${row.la}: 无分布`); continue; }

  const max = Math.max(...g.cells.map((c) => c[1]));
  const distribution = g.cells.map(([h, c]) => [h, round(Math.log1p(c) / Math.log1p(max))] as [string, number]);
  const iucn = (g.iucn ?? IUCN_OVERRIDES[row.la]?.code ?? "NE") as IndexEntry["iucn"];
  const zh = w.zh?.extract ? clean(t2s(w.zh.extract)) : ZH_FALLBACK[row.la];
  const en = w.en?.extract ? clean(w.en.extract) : "";
  if (!zh || !en) { errors.push(`${row.la}: 缺简介 zh=${!!zh} en=${!!en}`); continue; }

  const entry: IndexEntry = {
    id,
    names: { zh: row.zh, en: row.en, la: row.la },
    order: { ...order, la: g.order },
    family: { ...family, la: g.family },
    iucn,
    realms: row.realms as IndexEntry["realms"],
    migratory: row.migratory,
    featured: row.featured,
    sizeCm: row.sizeCm,
    habitat: row.habitat as IndexEntry["habitat"],
    diet: row.diet as IndexEntry["diet"],
    countries: mainCountries(g.countries),
    cellCount: g.cells.length,
    centroid: centroid(g.cells),
    thumb: w.photo?.thumb ?? null,
    illustration: existsSync(`public/illustrations/${id}.webp`) ? `/illustrations/${id}.webp` : null,
    mini: miniGrid(g.cells),
  };
  const sp: Species = {
    ...entry,
    gbifKey: g.gbifKey,
    occurrences: g.occurrences,
    iucnSource: IUCN_OVERRIDES[row.la] && !g.iucn
      ? { name: "IUCN Red List（人工核对）", year: 2025, url: `https://www.iucnredlist.org/search?query=${encodeURIComponent(row.la)}` }
      : { name: "IUCN Red List (via GBIF)", year: 2025, url: `https://www.gbif.org/species/${g.gbifKey}` },
    description: { zh, en },
    wiki: { zh: w.zh?.url ?? null, en: w.en?.url ?? null },
    wikidata: w.wikidata,
    photo: w.photo,
    audio: existsSync(`data/audio/${id}.json`) ? JSON.parse(readFileSync(`data/audio/${id}.json`, "utf8")) : null,
    distribution,
    monthly: g.monthly,
    months: Array.from({ length: 12 }, (_, i) => g.months[String(i + 1)] ?? 0),
    migration: migrationOf(row.la, row.migratory, g.monthly),
  };
  const r = SpeciesSchema.safeParse(sp);
  if (!r.success) { errors.push(`${row.la}: ${r.error.message.slice(0, 300)}`); continue; }
  writeFileSync(`${OUT}/species/${id}.json`, JSON.stringify(r.data));
  if (sp.migration) { routeN += sp.migration.routes.length; if (MIGRATION_ROUTES[row.la]) curatedN++; else inferredN++; }
  index.push(entry);
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
const atlas = IndexSchema.parse({ version: "1.0.0", generatedAt: new Date().toISOString(), count: index.length, species: index });
writeFileSync(`${OUT}/index.json`, JSON.stringify(atlas));
for (const k of Object.keys(MIGRATION_ROUTES)) if (!rows.some((r) => r.la === k)) console.warn("航线物种不在清单:", k);
console.log(`已生成 ${index.length} 种，精选 ${index.filter((e) => e.featured).length}，航线物种 文献 ${curatedN} / 推断 ${inferredN}，路线共 ${routeN} 条`);

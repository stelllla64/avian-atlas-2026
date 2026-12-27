/**
 * 从 GBIF 抓取：物种匹配、IUCN 等级、国家/月份分面、z1 密度瓦片（→H3 res3）、迁徙物种逐月分布（→H3 res2）。
 * 所有原始响应缓存在 data-cache/，输出 data/gbif/{id}.json
 */
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { latLngToCell } from "h3-js";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { cachedFetch, pool } from "./lib/fetch.mts";
import { readSpeciesList, toId } from "./lib/psv.mts";

const API = "https://api.gbif.org";
const OUT = "data/gbif";

type Pt = { lat: number; lng: number; n: number };

function decode(buf: Uint8Array, z: number, x: number, y: number): Pt[] {
  const t = new VectorTile(new PbfReader(buf));
  const layer = t.layers["occurrence"];
  if (!layer) return [];
  const size = 180 / 2 ** z;
  const pts: Pt[] = [];
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i);
    const n = Number((f.properties as Record<string, unknown>).total ?? 1);
    for (const ring of f.loadGeometry())
      for (const p of ring) {
        if (p.x < 0 || p.y < 0 || p.x >= layer.extent || p.y >= layer.extent) continue;
        pts.push({
          lng: -180 + (x + p.x / layer.extent) * size,
          lat: 90 - (y + p.y / layer.extent) * size,
          n,
        });
      }
  }
  return pts;
}

async function tiles(base: string, z: number): Promise<Pt[]> {
  const out: Pt[] = [];
  for (let x = 0; x < 2 ** (z + 1); x++)
    for (let y = 0; y < 2 ** z; y++) {
      const url = base.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
      const b = (await cachedFetch(url, "bin")) as Uint8Array | null;
      if (b && b.length) out.push(...decode(b, z, x, y));
    }
  return out;
}

function toCells(pts: Pt[], res: number, minN: number, max: number): [string, number][] {
  const m = new Map<string, number>();
  for (const p of pts) {
    if (Math.abs(p.lat) > 89.9) continue;
    const c = latLngToCell(p.lat, p.lng, res);
    m.set(c, (m.get(c) ?? 0) + p.n);
  }
  let arr = [...m.entries()].filter(([, n]) => n >= minN);
  if (arr.length < 3) arr = [...m.entries()]; // 稀有种保留全部记录
  arr.sort((a, b) => b[1] - a[1]);
  return arr.slice(0, max);
}

const rows = readSpeciesList();
await mkdir(OUT, { recursive: true });
let done = 0;
const failures: string[] = [];
await pool(rows, 4, async (row) => {
  const id = toId(row.la);
  const file = `${OUT}/${id}.json`;
  if (existsSync(file) && !process.argv.includes("--force")) {
    done++;
    return;
  }
  try {
    const m = (await cachedFetch(`${API}/v1/species/match?name=${encodeURIComponent(row.la)}&class=Aves&strict=false`, "json")) as Record<string, any>;
    if (!m?.usageKey || m.class !== "Aves") throw new Error(`未匹配 ${JSON.stringify(m).slice(0, 200)}`);
    const key: number = m.acceptedUsageKey ?? m.usageKey;
    const iucn = (await cachedFetch(`${API}/v1/species/${key}/iucnRedListCategory`, "json")) as Record<string, any> | null;
    const facets = (await cachedFetch(
      `${API}/v1/occurrence/search?taxonKey=${key}&limit=0&facet=month&facet=country&facetLimit=60&hasCoordinate=true&occurrenceStatus=PRESENT`,
      "json",
    )) as Record<string, any>;
    const fm = (field: string) =>
      Object.fromEntries(
        ((facets.facets ?? []).find((f: any) => f.field === field)?.counts ?? []).map((c: any) => [c.name, c.count]),
      );
    const density = await tiles(`${API}/v2/map/occurrence/density/{z}/{x}/{y}.mvt?srs=EPSG:4326&taxonKey=${key}`, 1);
    const total = density.reduce((s, p) => s + p.n, 0);
    const cells = toCells(density, 3, total > 5000 ? 3 : 1, 2500);
    let monthly: Record<string, [string, number][]> | undefined;
    if (row.migratory) {
      monthly = {};
      for (let mo = 1; mo <= 12; mo++) {
        const pts = await tiles(
          `${API}/v2/map/occurrence/adhoc/{z}/{x}/{y}.mvt?srs=EPSG:4326&taxonKey=${key}&month=${mo}&mode=GEO_CENTROID`,
          0,
        );
        monthly[mo] = toCells(pts, 2, 1, 400);
      }
    }
    await writeFile(
      file,
      JSON.stringify({
        la: row.la,
        gbifKey: key,
        gbifName: m.canonicalName,
        order: m.order,
        family: m.family,
        iucn: iucn?.code ?? null,
        iucnTaxonID: iucn?.iucnTaxonID ?? null,
        occurrences: facets.count ?? 0,
        months: fm("MONTH"),
        countries: fm("COUNTRY"),
        cells,
        monthly,
      }),
    );
    done++;
    if (done % 10 === 0) console.log(`GBIF ${done}/${rows.length}`);
  } catch (e) {
    failures.push(`${row.la}: ${String(e)}`);
  }
});
console.log(`完成 ${done}/${rows.length}`);
if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
}

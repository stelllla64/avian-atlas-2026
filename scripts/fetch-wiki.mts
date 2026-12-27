/**
 * 维基百科（中/英）摘要 + 维基共享资源图片许可，批量请求（每批 50 个标题，串行+退避），避免触发限流。
 * 输出 data/wiki/{id}.json
 */
import { mkdir, writeFile } from "node:fs/promises";
import { cachedFetch } from "./lib/fetch.mts";
import { readSpeciesList, toId } from "./lib/psv.mts";

const OUT = "data/wiki";
await mkdir(OUT, { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const strip = (s: string) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

type Page = { title: string; extract?: string; original?: { source: string }; pageprops?: { wikibase_item?: string } };

/** 批量查询页面，返回 请求标题 → 页面 */
async function pages(host: string, titles: string[], extra = ""): Promise<Map<string, Page>> {
  const out = new Map<string, Page>();
  for (const batch of chunks(titles, 20)) {
    const url =
      `https://${host}/w/api.php?action=query&format=json&formatversion=2&redirects=1` +
      `&prop=extracts|pageimages|pageprops&exintro=1&explaintext=1&exlimit=20&piprop=original&ppprop=wikibase_item${extra}` +
      `&titles=${encodeURIComponent(batch.join("|"))}`;
    const j = (await cachedFetch(url, "json")) as any;
    await sleep(1500);
    const map = new Map<string, string>();
    for (const n of j?.query?.normalized ?? []) map.set(n.from, n.to);
    for (const r of j?.query?.redirects ?? []) map.set(r.from, r.to);
    const byTitle = new Map<string, Page>((j?.query?.pages ?? []).filter((p: any) => !p.missing).map((p: any) => [p.title, p]));
    for (const t of batch) {
      let cur = t;
      for (let k = 0; k < 3 && map.has(cur); k++) cur = map.get(cur)!;
      const p = byTitle.get(cur);
      if (p?.extract && !/may refer to|可以指/.test(p.extract.slice(0, 200))) out.set(t, p);
    }
  }
  return out;
}

const rows = readSpeciesList();
const en = await pages("en.wikipedia.org", rows.map((r) => r.la));
const missingEn = rows.filter((r) => !en.has(r.la));
const en2 = await pages("en.wikipedia.org", missingEn.map((r) => r.en));
const enOf = (la: string, enName: string) => en.get(la) ?? en2.get(enName) ?? null;

const qids = rows.map((r) => enOf(r.la, r.en)?.pageprops?.wikibase_item).filter(Boolean) as string[];
const zhTitle = new Map<string, string>();
for (const batch of chunks(qids, 50)) {
  const j = (await cachedFetch(
    `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=sitelinks&sitefilter=zhwiki&ids=${batch.join("|")}`,
    "json",
  )) as any;
  await sleep(1500);
  for (const [q, e] of Object.entries<any>(j?.entities ?? {})) if (e.sitelinks?.zhwiki) zhTitle.set(q, e.sitelinks.zhwiki.title);
}
const zhReq = rows.map((r) => zhTitle.get(enOf(r.la, r.en)?.pageprops?.wikibase_item ?? "") ?? r.zh);
const zh = await pages("zh.wikipedia.org", [...new Set(zhReq)], "&variant=zh-cn");

const fileOf = (src?: string) => {
  const m = src && decodeURIComponent(src.split("?")[0]).match(/\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/]+)/);
  return m ? "File:" + m[1].replace(/_/g, " ") : null;
};
const files = new Set<string>();
rows.forEach((r, i) => {
  const f = fileOf(enOf(r.la, r.en)?.original?.source ?? zh.get(zhReq[i])?.original?.source);
  if (f) files.add(f);
});
const info = new Map<string, any>();
for (const batch of chunks([...files], 40)) {
  const j = (await cachedFetch(
    `https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=960&titles=${encodeURIComponent(batch.join("|"))}`,
    "json",
  )) as any;
  await sleep(1500);
  const norm = new Map<string, string>((j?.query?.normalized ?? []).map((n: any) => [n.to, n.from]));
  for (const p of j?.query?.pages ?? []) {
    const ii = p.imageinfo?.[0];
    if (!ii) continue;
    const md = ii.extmetadata ?? {};
    const url: string = ii.thumburl ?? ii.url;
    const rec = {
      url,
      thumb: url.replace(/\/960px-/, "/320px-"),
      author: strip(md.Artist?.value ?? "") || "Unknown",
      license: strip(md.LicenseShortName?.value ?? "") || "See source",
      source: ii.descriptionurl,
    };
    info.set(p.title, rec);
    if (norm.has(p.title)) info.set(norm.get(p.title)!, rec);
  }
}

let ok = 0;
const gaps: string[] = [];
for (const [i, r] of rows.entries()) {
  const e = enOf(r.la, r.en);
  const z = zh.get(zhReq[i]) ?? null;
  const f = fileOf(e?.original?.source ?? z?.original?.source);
  const photo = f ? (info.get(f) ?? null) : null;
  if (!e || !z || !photo) gaps.push(`${r.la}: ${!e ? "en " : ""}${!z ? "zh " : ""}${!photo ? "photo" : ""}`);
  else ok++;
  const page = (host: string, t: string) => `https://${host}/wiki/${encodeURIComponent(t.replace(/ /g, "_"))}`;
  await writeFile(
    `${OUT}/${toId(r.la)}.json`,
    JSON.stringify({
      la: r.la,
      wikidata: e?.pageprops?.wikibase_item ?? null,
      en: e ? { title: e.title, extract: e.extract, url: page("en.wikipedia.org", e.title) } : null,
      zh: z ? { title: z.title, extract: z.extract, url: page("zh.wikipedia.org", z.title) } : null,
      photo,
    }),
  );
}
console.log(`维基完整 ${ok}/${rows.length}`);
if (gaps.length) console.log("缺口:\n" + gaps.join("\n"));

/**
 * 鸟鸣音频：优先用 Wikidata P51（音频）字段，缺失时按拉丁名搜索维基共享资源。
 * 只保留 CC0 / 公有领域 / CC BY / CC BY-SA 授权的录音，按审核时间截取并做响度统一，转为单声道 mp3。
 * 输出 public/audio/{id}.mp3 与 data/audio/{id}.json，并回填 public/data/species/*.json 的 audio 字段。
 */
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { cachedFetch, pool } from "./lib/fetch.mts";

const FFMPEG = process.env.FFMPEG ?? "ffmpeg";
const SPECIES = "public/data/species";
await mkdir("public/audio", { recursive: true });
await mkdir("data/audio", { recursive: true });
await mkdir("data-cache/audio-raw", { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const strip = (s = "") => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const OK_LICENSE = /^(cc0|public domain|pd|cc[ -]by(-sa)?[ -]\d)/i;

type Audio = { src: string; author: string; license: string; source: string };

async function p51(qid: string): Promise<string[]> {
  const j = (await cachedFetch("https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims&ids=" + qid, "json")) as any;
  return (j?.entities?.[qid]?.claims?.P51 ?? []).map((c: any) => c.mainsnak?.datavalue?.value).filter(Boolean);
}

async function search(la: string): Promise<string[]> {
  const q = encodeURIComponent('"' + la + '" filetype:audio');
  const j = (await cachedFetch("https://commons.wikimedia.org/w/api.php?action=query&format=json&list=search&srnamespace=6&srlimit=8&srsearch=" + q, "json")) as any;
  return (j?.query?.search ?? []).map((s: any) => String(s.title).replace(/^File:/, ""));
}

async function info(file: string) {
  const t = encodeURIComponent("File:" + file);
  const j = (await cachedFetch("https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&titles=" + t, "json")) as any;
  const page: any = Object.values(j?.query?.pages ?? {})[0];
  const ii = page?.imageinfo?.[0];
  if (!ii) return null;
  const m = ii.extmetadata ?? {};
  return { url: ii.url as string, page: ii.descriptionurl as string, license: strip(m.LicenseShortName?.value), author: strip(m.Artist?.value) || "Unknown" };
}

const files = readdirSync(SPECIES).filter((f) => f.endsWith(".json"));
await pool(files, 3, async (f) => {
  const id = f.replace(/\.json$/, "");
  const metaPath = "data/audio/" + id + ".json";
  const out = "public/audio/" + id + ".mp3";
  if (existsSync(metaPath) && existsSync(out)) return;
  // Manually curated or quarantined: never repopulate from a text/pronunciation search.
  if (['balaeniceps-rex','sitta-yunnanensis','melopsittacus-undulatus','psittacus-erithacus','charadrius-dubius','passer-montanus','alauda-arvensis'].includes(id)) return;
  const sp = JSON.parse(readFileSync(path.join(SPECIES, f), "utf8"));
  const la: string = sp.names.la;
  try {
    const re = new RegExp(la.replace(/\s+/g, "[ _-]"), "i");
    const candidates = [...(sp.wikidata ? await p51(sp.wikidata) : []), ...(await search(la)).filter((t) => re.test(t))];
    for (const file of [...new Set(candidates)]) {
      if (!/\.(ogg|oga|mp3|wav|flac|opus|webm)$/i.test(file)) continue;
      if (/^(audio[-_ ]?t?x?ikipedia|LL[-_])|pronunciation|speaking|imitating|spoken|reading|narration|audio[-_ ]?wiki/i.test(file)) continue;
      const i = await info(file);
      await sleep(300);
      if (!i || !OK_LICENSE.test(i.license)) continue;
      const raw = (await cachedFetch(i.url, "bin")) as Uint8Array | null;
      if (!raw) continue;
      const tmp = path.resolve("data-cache/audio-raw", id + path.extname(file));
      await writeFile(tmp, raw);
      try {
        execFileSync(FFMPEG, ["-y", "-loglevel", "error", "-i", tmp, "-vn", "-t", "60", "-ac", "1", "-ar", "32000", "-b:a", "64k", "-af", "loudnorm=I=-18:TP=-2", out]);
      } catch { continue; }
      const a: Audio = { src: "/audio/" + id + ".mp3", author: i.author.slice(0, 120), license: i.license, source: i.page };
      await writeFile(metaPath, JSON.stringify(a, null, 1));
      console.log("ok", id, i.license);
      return;
    }
    console.log("--", id, "no usable recording");
  } catch (e) {
    console.log("xx", id, String(e).slice(0, 160));
  }
});

let n = 0;
for (const f of files) {
  const id = f.replace(/\.json$/, "");
  const p = path.join(SPECIES, f);
  const sp = JSON.parse(readFileSync(p, "utf8"));
  const metaPath = "data/audio/" + id + ".json";
  sp.audio = existsSync(metaPath) && existsSync("public/audio/" + id + ".mp3") ? JSON.parse(readFileSync(metaPath, "utf8")) : null;
  if (sp.audio) n++;
  writeFileSync(p, JSON.stringify(sp));
}
console.log("done " + n + "/" + files.length);

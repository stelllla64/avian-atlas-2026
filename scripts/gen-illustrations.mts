/**
 * 批量生成物种插画（层叠纸艺 + 水彩风格）。
 * 读取 .env.local 中的 IMAGE_API_BASE_URL / IMAGE_API_KEY，密钥不写入代码与日志。
 * 用法：npx tsx scripts/gen-illustrations.mts [--all] [--limit N] [--ids a,b] [--concurrency 3]
 * 已存在的插画会跳过；结果回填 public/data/index.json 与 species/*.json 的 illustration 字段。
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const ROOT = process.cwd();
const DATA = join(ROOT, "public", "data");
const OUT = join(ROOT, "public", "illustrations");
mkdirSync(OUT, { recursive: true });

function loadEnv(): Record<string, string> {
  const p = join(ROOT, ".env.local");
  if (!existsSync(p)) throw new Error("缺少 .env.local");
  const env: Record<string, string> = {};
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].trim();
  }
  return env;
}

const env = loadEnv();
const BASE = (env.IMAGE_API_BASE_URL ?? "").replace(/\/$/, "");
const KEY = env.IMAGE_API_KEY ?? "";
const MODEL = env.IMAGE_MODEL ?? "gpt-image-2.5";
if (!BASE || !KEY) throw new Error("IMAGE_API_BASE_URL / IMAGE_API_KEY 未配置");

const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const all = args.includes("--all");
const limit = Number(flag("--limit") ?? Infinity);
const ids = flag("--ids")?.split(",");
const concurrency = Number(flag("--concurrency") ?? 3);

type Entry = { id: string; names: { zh: string; en: string; la: string }; featured: boolean; illustration: string | null; sizeCm: number; habitat: string[] };
const indexPath = join(DATA, "index.json");
const index = JSON.parse(readFileSync(indexPath, "utf8")) as { species: Entry[] };

let todo = index.species.filter((s) => (ids ? ids.includes(s.id) : all || s.featured));
todo = todo.filter((s) => !existsSync(join(OUT, s.id + ".webp"))).slice(0, limit);
console.log("待生成 " + todo.length + " 张");

function prompt(s: Entry): string {
  return [
    "Naturalist field-guide illustration of a " + s.names.en + " (" + s.names.la + "), adult, accurate field marks, plumage colours, bill and leg colour true to the real species.",
    "Full body, side view, natural pose, about " + s.sizeCm + " cm bird.",
    "Layered cut-paper craft style with hand-painted watercolor texture, subtle paper edge shadows, warm cream paper background, centered with margin.",
    "No text, no letters, no frame, no border, single bird only.",
  ].join(" ");
}

async function gen(s: Entry): Promise<boolean> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(BASE + "/v1/images/generations", {
        method: "POST",
        headers: { Authorization: "Bearer " + KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ model: MODEL, prompt: prompt(s), size: "1024x1024", n: 1 }),
      });
      if (!res.ok) throw new Error("HTTP " + res.status + " " + (await res.text()).slice(0, 160));
      const j = (await res.json()) as { data?: { b64_json?: string; url?: string }[] };
      const d = j.data?.[0];
      let buf: Buffer;
      if (d?.b64_json) buf = Buffer.from(d.b64_json, "base64");
      else if (d?.url) buf = Buffer.from(await (await fetch(d.url)).arrayBuffer());
      else throw new Error("返回中没有图片");
      await sharp(buf).resize(640, 640, { fit: "cover" }).webp({ quality: 82 }).toFile(join(OUT, s.id + ".webp"));
      console.log("✓ " + s.id);
      return true;
    } catch (e) {
      console.log("× " + s.id + " 第" + attempt + "次：" + String(e).slice(0, 200));
      await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
  }
  return false;
}

let cursor = 0;
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (cursor < todo.length) { const s = todo[cursor++]; await gen(s); }
}));

// 回填 illustration 字段（以磁盘上实际存在的文件为准）
let n = 0;
for (const s of index.species) {
  const has = existsSync(join(OUT, s.id + ".webp"));
  s.illustration = has ? "/illustrations/" + s.id + ".webp" : null;
  if (has) n++;
  const sp = join(DATA, "species", s.id + ".json");
  if (existsSync(sp)) {
    const full = JSON.parse(readFileSync(sp, "utf8"));
    full.illustration = s.illustration;
    writeFileSync(sp, JSON.stringify(full));
  }
}
writeFileSync(indexPath, JSON.stringify(index));
console.log("完成，共有插画 " + n + " 张");

/** 校验生成的静态数据完整性；任一项不满足即失败 */
import { readFileSync, readdirSync } from "node:fs";
import { IndexSchema, SpeciesSchema } from "../lib/data/schema.ts";
import { readSpeciesList } from "./lib/psv.mts";

const rows = readSpeciesList();
const idx = IndexSchema.parse(JSON.parse(readFileSync("public/data/index.json", "utf8")));
const fail: string[] = [];
if (idx.count !== rows.length || idx.species.length !== rows.length) fail.push(`物种数 ${idx.count} ≠ 清单 ${rows.length}`);
const featured = idx.species.filter((s) => s.featured).length;
if (featured !== rows.filter((r) => r.featured).length) fail.push(`精选数 ${featured}`);
const ids = new Set(idx.species.map((s) => s.id));
if (ids.size !== idx.species.length) fail.push("id 重复");
let routes = 0, lines = 0;
const files = readdirSync("public/data/species");
for (const f of files) {
  const s = SpeciesSchema.parse(JSON.parse(readFileSync("public/data/species/" + f, "utf8")));
  if (!ids.has(s.id)) fail.push("多余文件 " + f);
  if (s.migration) { routes++; lines += s.migration.routes.length; if (!s.migration.routes.some((r) => r.primary)) fail.push(s.id + " 无主路线"); }
  for (const k of ["zh", "en", "la"] as const) if (!s.names[k]) fail.push(s.id + " 缺名 " + k);
}
if (files.length !== idx.count) fail.push(`详情文件 ${files.length} ≠ ${idx.count}`);
if (routes < 13) fail.push(`迁徙航线仅 ${routes}`);
if (fail.length) { console.error(fail.join("\n")); process.exit(1); }
console.log(`数据校验通过：${idx.count} 种，精选 ${featured}，迁徙物种 ${routes}，路线 ${lines} 条`);

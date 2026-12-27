import { readFileSync } from "node:fs";

export interface PsvRow {
  la: string;
  zh: string;
  en: string;
  realms: string[];
  migratory: boolean;
  sizeCm: number;
  habitat: string[];
  diet: string[];
  featured: boolean;
}

export function readSpeciesList(file = "data/species-list.psv"): PsvRow[] {
  return readFileSync(file, "utf8")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim() && !l.startsWith("#"))
    .map((l) => {
      const c = l.split("|");
      if (c.length !== 9) throw new Error(`列数错误: ${l}`);
      return {
        la: c[0].trim(),
        zh: c[1].trim(),
        en: c[2].trim(),
        realms: c[3].split(",").map((s) => s.trim()),
        migratory: c[4] === "1",
        sizeCm: Number(c[5]),
        habitat: c[6].split(",").map((s) => s.trim()),
        diet: c[7].split(",").map((s) => s.trim()),
        featured: c[8].trim() === "F",
      };
    });
}

export const toId = (la: string) => la.toLowerCase().replace(/[^a-z]+/g, "-");

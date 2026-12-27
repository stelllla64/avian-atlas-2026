import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { IndexSchema, SpeciesSchema } from "@/lib/data/schema";

const idx = IndexSchema.parse(JSON.parse(readFileSync("public/data/index.json", "utf8")));

describe("静态数据", () => {
  it("收录 242 种且三名齐全", () => {
    expect(idx.count).toBe(242);
    for (const s of idx.species) {
      expect(s.names.zh && s.names.en && s.names.la).toBeTruthy();
      expect(s.names.la).toMatch(/^[A-Z][a-z]+ [a-z-]+$/);
    }
  });
  it("包含著名濒危物种", () => {
    const threatened = idx.species.filter((s) => ["VU", "EN", "CR", "EW"].includes(s.iucn));
    expect(threatened.length).toBeGreaterThan(40);
    expect(idx.species.find((s) => s.names.la === "Nipponia nippon")?.iucn).toBe("EN");
  });
  it("详情文件符合 schema", () => {
    const s = SpeciesSchema.parse(JSON.parse(readFileSync("public/data/species/nipponia-nippon.json", "utf8")));
    expect(s.distribution.length).toBeGreaterThan(0);
    expect(s.months).toHaveLength(12);
  });
  it("录音文件和署名元数据一致，且标注不含 NC 或 ND", () => {
    let withAudio = 0;
    for (const e of idx.species) {
      const s = SpeciesSchema.parse(JSON.parse(readFileSync(`public/data/species/${e.id}.json`, "utf8")));
      if (!s.audio) continue;
      withAudio++;
      expect(existsSync(`public${s.audio.src}`)).toBe(true);
      expect(s.audio).toEqual(JSON.parse(readFileSync(`data/audio/${e.id}.json`, "utf8")));
      expect(s.audio.license).not.toMatch(/NC|ND/);
      expect(s.audio.author.length).toBeLessThan(80);
    }
    expect(withAudio).toBe(144);
  });
  it("两份替换录音的许可标注和存档记录一致", () => {
    for (const id of ["passer-montanus", "charadrius-dubius"]) {
      const recording = JSON.parse(readFileSync(`data/audio/${id}.json`, "utf8"));
      expect(recording.license).toBe("CC BY-SA 4.0");
    }
  });
});

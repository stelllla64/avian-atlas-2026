import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { IndexSchema, SpeciesSchema } from "@/lib/data/schema";
import { answerLocal, ChatAnswerSchema, findSpeciesMentions, parseCriteria } from "@/lib/data/search";

const idx = IndexSchema.parse(JSON.parse(readFileSync("public/data/index.json", "utf8")));
const entries = idx.species;
const getSpecies = async (id: string) => {
  const p = `public/data/species/${id}.json`;
  if (!existsSync(p)) return null;
  return SpeciesSchema.parse(JSON.parse(readFileSync(p, "utf8")));
};
const ask = async (q: string, locale: "zh" | "en" = "zh") => {
  const a = await answerLocal(q, entries, locale, getSpecies);
  ChatAnswerSchema.parse({ ...a, mode: "local" });
  return a;
};
const action = (a: Awaited<ReturnType<typeof ask>>, name: string) => a.actions.find((x) => x.name === name);

describe("物种名识别", () => {
  it("优先匹配最长的名字", () => {
    const ids = findSpeciesMentions("大白鹭在哪里", entries).map((s) => s.id);
    expect(ids).toContain("ardea-alba");
    expect(ids).not.toContain("egretta-garzetta");
  });
  it("识别英文名和拉丁名", () => {
    expect(findSpeciesMentions("tell me about the bald eagle", entries).map((s) => s.id)).toContain("haliaeetus-leucocephalus");
    expect(findSpeciesMentions("Grus japonensis", entries).map((s) => s.id)).toContain("grus-japonensis");
  });
});

describe("条件解析", () => {
  it("湿地里的候鸟", () => {
    const c = parseCriteria("湿地里的候鸟", entries);
    expect(c.habitat).toContain("wetland");
    expect(c.migratory).toBe(true);
  });
});

for (const locale of ["zh", "en"] as const) {
  const ex: string[] = JSON.parse(readFileSync(`messages/${locale}.json`, "utf8")).chat.examples;
  describe(`示例问题（${locale}）`, () => {
    it("季节位置：丹顶鹤冬季", async () => {
      const a = await ask(ex[0], locale);
      const fly = action(a, "flyTo");
      expect(a.speciesIds[0]).toBe("grus-japonensis");
      expect(fly?.name).toBe("flyTo");
      if (fly?.name === "flyTo") {
        expect(Math.abs(fly.args.lat - 33.6)).toBeLessThan(3);
        expect(Math.abs(fly.args.lng - 120.6)).toBeLessThan(3);
      }
    });
    it("条件筛选：非洲极危", async () => {
      const a = await ask(ex[1], locale);
      expect(a.speciesIds).toEqual(expect.arrayContaining(["necrosyrtes-monachus", "spheniscus-demersus"]));
      const f = action(a, "setFilter");
      expect(f?.name === "setFilter" && f.args.realms).toContain("AT");
      expect(f?.name === "setFilter" && f.args.iucn).toContain("CR");
    });
    it("比较：白头海雕和金雕", async () => {
      const a = await ask(ex[2], locale);
      const c = action(a, "compareSpecies");
      expect(c?.name === "compareSpecies" && [...c.args.ids].sort()).toEqual(["aquila-chrysaetos", "haliaeetus-leucocephalus"]);
    });
    it("迁徙：东方白鹳", async () => {
      const a = await ask(ex[3], locale);
      const p = action(a, "playMigration");
      expect(p?.name === "playMigration" && p.args.id).toBe("ciconia-boyciana");
    });
    it("条件筛选：湿地候鸟", async () => {
      const a = await ask(ex[4], locale);
      expect(a.speciesIds.length).toBeGreaterThan(0);
      const f = action(a, "setFilter");
      expect(f?.name === "setFilter" && f.args.migratory).toBe(true);
    });
  });
}

describe("兜底", () => {
  it("无关问题给出提示", async () => {
    const a = await ask("今天天气怎么样");
    expect(a.content.length).toBeGreaterThan(0);
    expect(a.actions).toEqual([]);
  });
});
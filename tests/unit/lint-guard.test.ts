import { describe, it, expect } from "vitest";
import { ESLint } from "eslint";
import path from "node:path";

const eslint = new ESLint({ cwd: path.resolve(__dirname, "../..") });
const bad = "export function Bad({ s }: { s: { names: { zh: string } } }) { return <span>{s.names.zh}</span>; }\n";
const ok = "import { BirdName } from '@/components/bird/BirdName';\nexport function Ok({ s }: { s: { names: { zh: string; en: string; la: string } } }) { return <BirdName names={s.names} locale='zh' />; }\n";

const guardHits = async (code: string, file: string) => {
  const [res] = await eslint.lintText(code, { filePath: file });
  return res.messages.filter((m) => m.ruleId === "no-restricted-syntax").length;
};

describe("鸟名 ESLint 守卫", () => {
  it("组件中直接读取 names.zh 会报错", async () => {
    expect(await guardHits(bad, "components/atlas/Bad.tsx")).toBeGreaterThan(0);
  }, 30000);
  it("通过 BirdName 渲染不报错", async () => {
    expect(await guardHits(ok, "components/atlas/Ok.tsx")).toBe(0);
  }, 30000);
  it("BirdName.tsx 自身允许读取", async () => {
    expect(await guardHits(bad, "components/bird/BirdName.tsx")).toBe(0);
  }, 30000);
});

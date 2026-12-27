import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/** 鸟名守卫：鸟名只能经 <BirdName> 或 birdNameText() 输出，保证始终带拉丁名 */
const birdNameGuard = [
  {
    selector: "MemberExpression[object.property.name='names'][property.name=/^(zh|en|la)$/]",
    message: "不得直接读取 names.zh/en/la，请使用 <BirdName> 或 birdNameText()，确保鸟名后带拉丁名。",
  },
  {
    selector: "MemberExpression[object.name='names'][property.name=/^(zh|en|la)$/]",
    message: "不得直接读取 names.zh/en/la，请使用 <BirdName> 或 birdNameText()，确保鸟名后带拉丁名。",
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "stores/**/*.ts", "lib/agent/**/*.ts"],
    rules: { "no-restricted-syntax": ["error", ...birdNameGuard] },
  },
  {
    files: ["components/bird/BirdName.tsx", "lib/i18n/birdName.ts"],
    rules: { "no-restricted-syntax": "off" },
  },
  {
    files: ["scripts/**/*.mts"],
    rules: { "@typescript-eslint/no-explicit-any": "off" },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "public/**", "test-results/**", "playwright-report/**", "design-refs/**", ".cache/**"]),
]);

export default eslintConfig;

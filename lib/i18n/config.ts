import { LOCALES, type Locale } from "@/lib/data/schema";

export { LOCALES };
export type { Locale };
export const DEFAULT_LOCALE: Locale = "zh";

export function hasLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

/** 根据 Accept-Language 选择语言：只要首选语言是中文就用 zh，否则 en */
export function pickLocale(acceptLanguage: string | null | undefined): Locale {
  if (!acceptLanguage) return DEFAULT_LOCALE;
  const langs = acceptLanguage
    .split(",")
    .map((part) => {
      const [tag, q] = part.trim().split(";q=");
      return { tag: tag.toLowerCase(), q: q ? Number(q) : 1 };
    })
    .sort((a, b) => b.q - a.q);
  for (const { tag } of langs) {
    if (tag.startsWith("zh")) return "zh";
    if (tag.startsWith("en")) return "en";
  }
  return DEFAULT_LOCALE;
}

/** 把路径中的语言段替换为目标语言 */
export function switchLocalePath(pathname: string, target: Locale): string {
  const parts = pathname.split("/");
  if (parts.length > 1 && hasLocale(parts[1])) parts[1] = target;
  else parts.splice(1, 0, target);
  const out = parts.join("/");
  if (out === "" || out === "/") return "/" + target;
  return out;
}

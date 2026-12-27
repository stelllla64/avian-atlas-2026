import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const CACHE = path.resolve("data-cache");
const UA = process.env.AVIAN_DATA_UA ?? "AvianAtlas/0.1 (student competition project)";

function key(url: string) {
  return createHash("sha1").update(url).digest("hex");
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/** 带磁盘缓存与重试的抓取；返回 null 表示 204/404 */
export async function cachedFetch(url: string, kind: "json" | "bin", headers: Record<string, string> = {}): Promise<unknown | Uint8Array | null> {
  await mkdir(CACHE, { recursive: true });
  const file = path.join(CACHE, key(url) + (kind === "json" ? ".json" : ".bin"));
  const empty = file + ".empty";
  if (existsSync(empty)) return null;
  if (existsSync(file)) {
    const buf = await readFile(file);
    return kind === "json" ? JSON.parse(buf.toString("utf8")) : new Uint8Array(buf);
  }
  let lastErr: unknown;
  for (let i = 0; i < 5; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, "Api-User-Agent": UA, ...headers }, signal: AbortSignal.timeout(20000) });
      if (res.status === 204 || res.status === 404) {
        await writeFile(empty, "");
        return null;
      }
      if (res.status === 429) {
        const ra = Number(res.headers.get("retry-after")) || 30;
        if (process.env.FETCH_DEBUG) console.error(`429, wait ${ra}s`);
        await sleep(ra * 1000);
        throw new Error("HTTP 429");
      }
      if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      if (kind === "json") {
        const j = await res.json();
        await writeFile(file, JSON.stringify(j));
        return j;
      }
      const b = new Uint8Array(await res.arrayBuffer());
      await writeFile(file, b);
      return b;
    } catch (e) {
      lastErr = e;
      if (process.env.FETCH_DEBUG) console.error(`retry ${i} ${url.slice(0, 100)} ${String(e)}`);
      await sleep(800 * 2 ** i);
    }
  }
  throw new Error(`fetch failed ${url}: ${String(lastErr)}`);
}

export async function pool<T, R>(items: T[], n: number, fn: (t: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}



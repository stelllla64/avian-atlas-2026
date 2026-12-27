import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AtlasIndex, Species } from './schema';

/**
 * 直接读文件的数据加载器，不依赖 Next.js 的页面缓存。
 * 用在流式接口（响应开始后已不在页面请求上下文里）、评测脚本和 MCP 服务中。
 */
const DATA_DIR = process.env.AVIAN_DATA_DIR ?? join(process.cwd(), 'public', 'data');
const ID = /^[a-z]+(-[a-z]+)+$/;
const MAX_CACHED = 64;

let indexCache: Promise<AtlasIndex> | null = null;
const speciesCache = new Map<string, Species>();

export function readIndex(): Promise<AtlasIndex> {
  if (!indexCache) {
    indexCache = readFile(join(DATA_DIR, 'index.json'), 'utf8').then((raw) => JSON.parse(raw) as AtlasIndex);
    indexCache.catch(() => {
      indexCache = null;
    });
  }
  return indexCache;
}

/** id 只允许小写字母和连字符，防止路径穿越 */
export async function readSpecies(id: string): Promise<Species | null> {
  if (!ID.test(id)) return null;
  const hit = speciesCache.get(id);
  if (hit) return hit;
  try {
    const sp = JSON.parse(await readFile(join(DATA_DIR, 'species', id + '.json'), 'utf8')) as Species;
    if (speciesCache.size >= MAX_CACHED) speciesCache.delete(speciesCache.keys().next().value as string);
    speciesCache.set(id, sp);
    return sp;
  } catch {
    return null;
  }
}

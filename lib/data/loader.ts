import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cacheLife } from 'next/cache';
import type { AtlasIndex, Species } from './schema';

const DATA_DIR = join(process.cwd(), 'public', 'data');

/** 加载精简索引 */
export async function loadIndex(): Promise<AtlasIndex> {
  'use cache';
  cacheLife('hours');
  const raw = await readFile(join(DATA_DIR, 'index.json'), 'utf8');
  return JSON.parse(raw) as AtlasIndex;
}

/** 加载单个物种详情；id 只允许小写字母和连字符，防止路径穿越 */
export async function loadSpecies(id: string): Promise<Species | null> {
  'use cache';
  cacheLife('hours');
  if (!/^[a-z]+(-[a-z]+)+$/.test(id)) return null;
  try {
    const raw = await readFile(join(DATA_DIR, 'species', id + '.json'), 'utf8');
    return JSON.parse(raw) as Species;
  } catch {
    return null;
  }
}

/** 根据 ID 列表批量加载物种 */
export async function loadSpeciesMany(ids: string[]): Promise<Record<string, Species>> {
  const list = await Promise.all(ids.map((id) => loadSpecies(id)));
  const result: Record<string, Species> = {};
  list.forEach((sp, i) => {
    if (sp) result[ids[i]] = sp;
  });
  return result;
}

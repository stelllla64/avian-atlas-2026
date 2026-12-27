import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildBm25, type Bm25Index } from './bm25';
import type { Passage } from './chunk';

/** RAG 索引文件：段落正文与元数据（JSON）+ 量化后的向量（二进制） */
export const RAG_DIR = join(process.cwd(), 'data', 'rag');
export const PASSAGES_FILE = 'passages.json';
export const VECTORS_FILE = 'vectors.bin';

export interface RagMeta {
  version: number;
  model: string;
  dim: number;
  count: number;
  builtAt: string;
  passages: Passage[];
}

export interface RagIndex {
  meta: Omit<RagMeta, 'passages'>;
  passages: Passage[];
  /** count × dim 的 int8 矩阵；向量文件缺失时为 null，只能做关键词检索 */
  vectors: Int8Array | null;
  bm25: Bm25Index;
  bySpecies: Map<string, number[]>;
}

let cached: Promise<RagIndex> | null = null;

async function load(dir: string): Promise<RagIndex> {
  const meta = JSON.parse(await readFile(join(dir, PASSAGES_FILE), 'utf8')) as RagMeta;
  const { passages, ...rest } = meta;
  let vectors: Int8Array | null = null;
  try {
    const buf = await readFile(join(dir, VECTORS_FILE));
    if (buf.byteLength === passages.length * meta.dim) vectors = new Int8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  } catch {
    vectors = null;
  }
  const bySpecies = new Map<string, number[]>();
  passages.forEach((p, i) => {
    const list = bySpecies.get(p.speciesId);
    if (list) list.push(i);
    else bySpecies.set(p.speciesId, [i]);
  });
  // 名字和正文一起建关键词索引，名字重复一次以提高权重
  const bm25 = buildBm25(passages.map((p) => p.title + ' ' + p.title + ' ' + p.text));
  return { meta: rest, passages, vectors, bm25, bySpecies };
}

/** 加载并缓存索引；索引不存在时抛错，由调用方决定如何降级 */
export function loadRagIndex(dir = RAG_DIR): Promise<RagIndex> {
  if (!cached) {
    cached = load(dir);
    cached.catch(() => {
      cached = null;
    });
  }
  return cached;
}

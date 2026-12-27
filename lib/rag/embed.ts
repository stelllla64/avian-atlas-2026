import { join } from 'node:path';

/**
 * RAG 向量模型：在本机运行的小型多语言模型 multilingual-e5-small（384 维，量化后约 120 MB）。
 * 不依赖任何付费接口，中文问题也能匹配到英文段落。
 * 模型文件首次使用时下载到 .cache/transformers（可用 RAG_MODEL_DIR 改位置、HF_ENDPOINT 改下载源）；
 * 下载或加载失败时，检索自动退回只用关键词。
 */
export const EMBED_MODEL = 'Xenova/multilingual-e5-small';
export const EMBED_DIM = 384;

type Extractor = (
  texts: string[],
  opts: { pooling: 'mean'; normalize: boolean },
) => Promise<{ data: Float32Array; dims: number[] }>;

let extractor: Promise<Extractor> | null = null;

async function load(): Promise<Extractor> {
  const { env, pipeline } = await import('@huggingface/transformers');
  env.cacheDir = process.env.RAG_MODEL_DIR ?? join(process.cwd(), '.cache', 'transformers');
  env.remoteHost = process.env.HF_ENDPOINT ?? 'https://hf-mirror.com';
  env.allowLocalModels = false;
  const ex = await pipeline('feature-extraction', EMBED_MODEL, { dtype: 'q8' });
  return ex as unknown as Extractor;
}

/** 懒加载模型；失败后下次调用会重试 */
export function getExtractor(): Promise<Extractor> {
  if (!extractor) {
    extractor = load();
    extractor.catch(() => {
      extractor = null;
    });
  }
  return extractor;
}

/** e5 系列要求给问题和段落加不同前缀 */
export async function embed(texts: string[], kind: 'query' | 'passage'): Promise<Float32Array[]> {
  const ex = await getExtractor();
  const out = await ex(texts.map((t) => kind + ': ' + t), { pooling: 'mean', normalize: true });
  const dim = out.dims[1];
  return texts.map((_, i) => out.data.slice(i * dim, (i + 1) * dim));
}

/** 把单位向量压成 int8，体积降到四分之一，对排序几乎没有影响 */
export function quantize(vec: Float32Array): Int8Array {
  const q = new Int8Array(vec.length);
  for (let i = 0; i < vec.length; i++) q[i] = Math.max(-127, Math.min(127, Math.round(vec[i] * 127)));
  return q;
}

/**
 * 生成 RAG 索引：把 242 个物种切成段落，用本机向量模型算出每段的向量。
 * 用法：pnpm rag:build        （只做关键词索引时加 --no-vectors）
 * 输出：data/rag/passages.json（段落与元数据）、data/rag/vectors.bin（int8 向量矩阵）
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SpeciesSchema } from '../lib/data/schema.ts';
import { passagesOf, type Passage } from '../lib/rag/chunk.ts';
import { EMBED_DIM, EMBED_MODEL, embed, quantize } from '../lib/rag/embed.ts';
import { PASSAGES_FILE, RAG_DIR, VECTORS_FILE, type RagMeta } from '../lib/rag/store.ts';

const SPECIES_DIR = join(process.cwd(), 'public', 'data', 'species');
const noVectors = process.argv.includes('--no-vectors');
const BATCH = 16;

const passages: Passage[] = [];
const files = readdirSync(SPECIES_DIR).filter((f) => f.endsWith('.json')).sort();
for (const f of files) {
  const sp = SpeciesSchema.parse(JSON.parse(readFileSync(join(SPECIES_DIR, f), 'utf8')));
  passages.push(...passagesOf(sp));
}
const kinds = passages.reduce<Record<string, number>>((a, p) => ((a[p.kind] = (a[p.kind] ?? 0) + 1), a), {});
console.log(`物种 ${files.length} 个，段落 ${passages.length} 段`, kinds);

mkdirSync(RAG_DIR, { recursive: true });
const meta: RagMeta = { version: 1, model: EMBED_MODEL, dim: EMBED_DIM, count: passages.length, builtAt: new Date().toISOString(), passages };
writeFileSync(join(RAG_DIR, PASSAGES_FILE), JSON.stringify(meta));
console.log('已写入', PASSAGES_FILE);

if (noVectors) {
  console.log('跳过向量（--no-vectors）');
} else {
  const matrix = new Int8Array(passages.length * EMBED_DIM);
  const t0 = Date.now();
  for (let i = 0; i < passages.length; i += BATCH) {
    const batch = passages.slice(i, i + BATCH);
    const vecs = await embed(batch.map((p) => p.title + '. ' + p.text), 'passage');
    vecs.forEach((v, j) => {
      if (v.length !== EMBED_DIM) throw new Error('向量维度不符：' + v.length);
      matrix.set(quantize(v), (i + j) * EMBED_DIM);
    });
    if ((i / BATCH) % 10 === 0) console.log(`  向量 ${Math.min(i + BATCH, passages.length)}/${passages.length}`);
  }
  writeFileSync(join(RAG_DIR, VECTORS_FILE), Buffer.from(matrix.buffer));
  console.log(`已写入 ${VECTORS_FILE}（${(matrix.byteLength / 1024).toFixed(0)} KB，用时 ${((Date.now() - t0) / 1000).toFixed(1)} 秒）`);
}

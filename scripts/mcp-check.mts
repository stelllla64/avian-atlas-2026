/**
 * MCP 服务自检：像真实客户端一样启动 mcp/server.mjs，列出工具并逐个调用。
 * 用法：pnpm mcp:check
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const transport = new StdioClientTransport({ command: process.execPath, args: [join(root, 'mcp', 'server.mjs')], stderr: 'pipe' });
const client = new Client({ name: 'avian-atlas-check', version: '1.0.0' });

let failed = 0;
const check = (name: string, ok: boolean, detail: string) => {
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${name}  ${detail}`);
};
const text = (r: unknown) => ((r as { content?: { type: string; text?: string }[] }).content ?? []).map((c) => c.text ?? '').join('');
const call = async (name: string, args: Record<string, unknown>) => {
  const r = await client.callTool({ name, arguments: args });
  return { isError: Boolean(r.isError), text: text(r) };
};
const parse = (s: string) => JSON.parse(s) as Record<string, any>;

try {
  await client.connect(transport);
  const info = client.getServerVersion();
  check('连接', info?.name === 'avian-atlas', `${info?.name} ${info?.version}`);

  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name).sort();
  const expected = ['compare_species', 'get_migration_route', 'get_species', 'search_passages', 'search_species'];
  check('工具列表', JSON.stringify(names) === JSON.stringify(expected), names.join(', '));
  check('工具均标注只读', tools.every((t) => t.annotations?.readOnlyHint === true), '');

  const s = parse((await call('search_species', { realms: ['AT'], iucn: ['CR'] })).text);
  check('search_species 非洲极危', s.total === 2 && s.species.some((x: { id: string }) => x.id === 'spheniscus-demersus'), `total=${s.total}`);

  const g = parse((await call('get_species', { id: 'grus-japonensis' })).text);
  check('get_species 丹顶鹤', g.family === '鹤科' && g.iucn === 'VU' && g.sizeCm === 150, `${g.name} · ${g.family} · ${g.iucn} · ${g.sizeCm} cm`);

  const ge = parse((await call('get_species', { id: 'grus-japonensis', locale: 'en' })).text);
  check('get_species 英文', ge.name === 'Red-crowned Crane Grus japonensis', ge.name);

  const p = parse((await call('search_passages', { query: '哪种鸟因为头顶有红色肉冠而得名', k: 3 })).text);
  check('search_passages 语义检索', p.passages[0]?.speciesId === 'grus-japonensis' && Boolean(p.passages[0]?.source?.url), `${p.retrieval} · 第一条 ${p.passages[0]?.id}`);

  const m = parse((await call('get_migration_route', { id: 'ciconia-boyciana' })).text);
  check('get_migration_route 东方白鹳', m.routes.length === 2 && m.routes[0].waypoints.length >= 2, m.routes.map((r: { flyway: string }) => r.flyway).join(' / '));

  const c = parse((await call('compare_species', { ids: ['haliaeetus-leucocephalus', 'struthio-camelus'] })).text);
  check('compare_species', c.species.length === 2 && c.largest === 'struthio-camelus', `largest=${c.largest}`);

  const bad = await call('get_species', { id: 'raphus-cucullatus' });
  check('不存在的物种返回错误', bad.isError && bad.text.includes('not in the atlas'), bad.text.slice(0, 60));

  const invalid = await client.callTool({ name: 'get_species', arguments: { id: '../../etc/passwd' } }).then(
    (r) => Boolean(r.isError),
    () => true,
  );
  check('非法 id 被拒绝', invalid, '');

  const { resources } = await client.listResources();
  const o = await client.readResource({ uri: 'avian-atlas://overview' });
  const ov = parse((o.contents[0] as { text: string }).text);
  check('资源 overview', resources.length === 1 && ov.species === 242 && ov.knowledgeBase?.passages > 0, `species=${ov.species} · passages=${ov.knowledgeBase?.passages} · vectors=${ov.knowledgeBase?.vectors}`);
} catch (err) {
  failed++;
  console.error('✗ 自检中断：', err instanceof Error ? err.message : err);
} finally {
  await client.close().catch(() => {});
}
console.log(failed ? `\n${failed} 项未通过` : '\n全部通过');
process.exit(failed ? 1 : 0);

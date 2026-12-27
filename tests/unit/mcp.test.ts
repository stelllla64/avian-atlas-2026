import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAtlasServer } from '@/lib/mcp/server';

const server = createAtlasServer();
const client = new Client({ name: 'unit-test', version: '1.0.0' });

beforeAll(async () => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
});
afterAll(async () => {
  await client.close();
  await server.close();
});

const call = async (name: string, args: Record<string, unknown>) => {
  const r = await client.callTool({ name, arguments: args });
  const text = (r.content as { text?: string }[]).map((c) => c.text ?? '').join('');
  return { isError: Boolean(r.isError), text, data: r.isError ? null : JSON.parse(text) };
};

describe('MCP 服务', () => {
  it('提供五个只读工具', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(['compare_species', 'get_migration_route', 'get_species', 'search_passages', 'search_species']);
    expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
  });

  it('search_species 按条件筛选', async () => {
    const { data } = await call('search_species', { realms: ['AT'], iucn: ['CR'] });
    expect(data.total).toBe(2);
    expect(data.species.map((s: { id: string }) => s.id).sort()).toEqual(['necrosyrtes-monachus', 'spheniscus-demersus']);
  });

  it('search_species 的 limit 生效', async () => {
    const { data } = await call('search_species', { migratory: true, limit: 3 });
    expect(data.returned).toBe(3);
    expect(data.total).toBeGreaterThan(3);
  });

  it('get_species 返回资料卡，鸟名带拉丁学名', async () => {
    const zh = (await call('get_species', { id: 'grus-japonensis' })).data;
    expect(zh).toMatchObject({ name: '丹顶鹤 Grus japonensis', family: '鹤科', iucn: 'VU', sizeCm: 150 });
    const en = (await call('get_species', { id: 'grus-japonensis', locale: 'en' })).data;
    expect(en.name).toBe('Red-crowned Crane Grus japonensis');
  });

  it('get_migration_route 返回航线和逐月观测', async () => {
    const { data } = await call('get_migration_route', { id: 'ciconia-boyciana' });
    expect(data.routes).toHaveLength(2);
    expect(data.routes[0].waypoints.length).toBeGreaterThan(2);
    expect(Object.keys(data.observationsByMonth)).toHaveLength(12);
  });

  it('留鸟没有航线时给出说明', async () => {
    const { data } = await call('get_migration_route', { id: 'struthio-camelus' });
    expect(data.routes).toEqual([]);
    expect(data.note).toContain('Resident');
  });

  it('compare_species 指出体型最大的物种', async () => {
    const { data } = await call('compare_species', { ids: ['haliaeetus-leucocephalus', 'struthio-camelus'] });
    expect(data.largest).toBe('struthio-camelus');
  });

  it('图鉴里没有的物种返回错误而不是编造', async () => {
    const r = await call('get_species', { id: 'raphus-cucullatus' });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('not in the atlas');
    const c = await call('compare_species', { ids: ['grus-japonensis', 'raphus-cucullatus'] });
    expect(c.isError).toBe(true);
  });

  it('拒绝不合规的物种编号', async () => {
    const rejected = await client.callTool({ name: 'get_species', arguments: { id: '../../etc/passwd' } }).then(
      (r) => Boolean(r.isError),
      () => true,
    );
    expect(rejected).toBe(true);
  });

  it('概览资源给出物种总数', async () => {
    const r = await client.readResource({ uri: 'avian-atlas://overview' });
    const overview = JSON.parse((r.contents[0] as { text: string }).text);
    expect(overview.species).toBe(242);
    expect(overview.byIucn.CR).toBeGreaterThan(0);
  });
});

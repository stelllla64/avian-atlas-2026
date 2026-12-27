import { expect, test } from '@playwright/test';

// 需要真实的大模型（.env.local 中的 CHAT_* 或 VISION_*），默认跳过；设置 E2E_SLOW=1 时运行
test.describe('鸟鸣讲解', () => {
  test.skip(!process.env.E2E_SLOW, '慢测试：设置 E2E_SLOW=1 运行');
  test.setTimeout(60_000);

  test('由大模型写出讲解，只谈给出的候选鸟种', async ({ request }) => {
    const res = await request.post('/api/listen/explain', {
      data: {
        locale: 'zh',
        species: [
          { name: '大杜鹃', la: 'Cuculus canorus', confidence: 0.82 },
          { name: '四声杜鹃', la: 'Cuculus micropterus', confidence: 0.41 },
        ],
      },
    });
    expect(res.status()).toBe(200);
    const json = (await res.json()) as { text: string; local: boolean };
    expect(json.local).toBe(false);
    expect(json.text).toContain('大杜鹃');
    expect(json.text.length).toBeGreaterThan(60);
  });
});

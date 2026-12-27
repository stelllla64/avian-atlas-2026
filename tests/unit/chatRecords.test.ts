// @vitest-environment node
import { expect, describe, it } from 'vitest';
import { runChat, collectAnswer } from '@/lib/ai/engine';
import { ChatFinalSchema, type ChatBody } from '@/lib/ai/events';
import { readIndex, readSpecies } from '@/lib/data/fsLoader';
import { parseCriteria, querySpecies } from '@/lib/data/search';

const { species: entries } = await readIndex();
async function ask(q: string, context = '', locale: 'zh' | 'en' = 'zh') {
  const messages: ChatBody['messages'] = [];
  if (context) messages.push({ role: 'user', content: context }, { role: 'assistant', content: 'OK' });
  messages.push({ role: 'user', content: q });
  return ChatFinalSchema.parse(await collectAnswer(runChat({ locale, mode: 'local', messages }, { entries, loadSpecies: readSpecies, resolved: null })));
}

describe('图鉴问答 · 月度记录与结构化核验', () => {
  it.each(['云雀四月与八月观测记录分别是多少？', '云雀四月和八月记录相差多少？', '把它和八月比一下', '云雀四月比八月多多少条？'])('%s', async q => {
    const answer = await ask(q, '请看云雀在四月的观测情况。');
    expect(answer.observations).toMatchObject({ months: [4, 8], counts: [608116, 99151] });
    expect(answer.content).toContain('508,965');
    expect(answer.actions).toEqual([]);
  });
  it('追问沿用唯一物种，显式换鸟优先，日期无效或对象不明时追问', async () => {
    expect((await ask('那八月呢？', '云雀四月有多少条？')).content).toContain('99,151');
    expect((await ask('What about August?', 'Eurasian Skylark in April', 'en')).observations?.counts).toEqual([99151]);
    expect((await ask('丹顶鹤八月呢？', '云雀四月')).speciesIds).toEqual(['grus-japonensis']);
    for (const q of ['云雀十三月呢？', '云雀4月与4月', '那八月呢？', '把它和八月比一下']) {
      const ans = await ask(q, '对比云雀与丹顶鹤');
      expect(ans.observations).toBeUndefined();
      expect(ans.speciesIds).toEqual([]);
    }
    expect((await ask('那八月呢？')).speciesIds).toEqual([]);
  });
  it('直接返回索引字段或明确未收录，不生成假引文和地图动作', async () => {
    expect((await ask('云雀属于什么科？')).content).toContain('百灵科');
    expect((await ask('东方白鹳主要吃什么？')).content).toContain('鱼');
    for (const q of ['图鉴里有渡渡鸟吗？', '图鉴收录了虚构鸟吗？']) {
      const ans = await ask(q);
      expect(ans.content).toContain('未找到');
      expect([ans.speciesIds, ans.actions, ans.citations]).toEqual([[], [], []]);
    }
  });
  it('宽泛类名不误锁定到单一物种', () => {
    const matches = querySpecies(entries, parseCriteria('哪种兀鹫会遭遇投毒？', entries));
    expect(matches.length).toBeGreaterThan(1);
    expect(matches.map((s) => s.id)).toContain('necrosyrtes-monachus');
  });
});

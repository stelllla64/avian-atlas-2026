import { describe, it, expect, beforeEach } from 'vitest';
import { useMapStore } from '@/stores/mapStore';
import { useFilterStore } from '@/stores/filterStore';
import { useAssistantStore } from '@/stores/assistantStore';

describe('mapStore', () => {
  beforeEach(() => {
    useMapStore.setState({ view: '2d', latitude: 20, longitude: 100, zoom: 2, highlightedSpeciesId: null });
  });
  
  it('切换视图', () => {
    useMapStore.getState().switchView('3d');
    expect(useMapStore.getState().view).toBe('3d');
  });
  
  it('flyTo 更新坐标', () => {
    useMapStore.getState().flyTo(30, 120, 5);
    const s = useMapStore.getState();
    expect(s.latitude).toBe(30);
    expect(s.longitude).toBe(120);
    expect(s.zoom).toBe(5);
  });
  
  it('高亮物种', () => {
    useMapStore.getState().highlightSpecies('test-species');
    expect(useMapStore.getState().highlightedSpeciesId).toBe('test-species');
  });
});

describe('filterStore', () => {
  beforeEach(() => {
    useFilterStore.getState().reset();
  });
  
  it('切换 IUCN 筛选', () => {
    useFilterStore.getState().toggleIucn('EN');
    expect(useFilterStore.getState().iucn).toContain('EN');
    useFilterStore.getState().toggleIucn('EN');
    expect(useFilterStore.getState().iucn).not.toContain('EN');
  });
  
  it('设置关键词', () => {
    useFilterStore.getState().setKeyword('朱鹮');
    expect(useFilterStore.getState().keyword).toBe('朱鹮');
  });
  
  it('reset 清空筛选', () => {
    useFilterStore.getState().toggleIucn('CR');
    useFilterStore.getState().setKeyword('测试');
    useFilterStore.getState().reset();
    expect(useFilterStore.getState().iucn).toEqual([]);
    expect(useFilterStore.getState().keyword).toBe('');
  });
});

describe('assistantStore', () => {
  beforeEach(() => {
    useAssistantStore.getState().clearMessages();
  });
  
  it('切换面板', () => {
    expect(useAssistantStore.getState().panelOpen).toBe(false);
    useAssistantStore.getState().togglePanel();
    expect(useAssistantStore.getState().panelOpen).toBe(true);
  });
  
  it('添加消息', () => {
    useAssistantStore.getState().addMessage({ role: 'user', content: '测试' });
    const msgs = useAssistantStore.getState().messages;
    expect(msgs.length).toBe(1);
    expect(msgs[0].content).toBe('测试');
  });
});

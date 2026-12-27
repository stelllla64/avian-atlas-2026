import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { MODEL_HEADER, type Protocol } from '@/lib/ai/clientConfig';

/**
 * 用户自己的模型配置，只保存在这台设备的浏览器里（localStorage）。
 * 开启后，每次提问时随请求头发给本站服务器，由服务器转发给对应的模型服务商。
 */
export interface ModelSettings {
  enabled: boolean;
  presetId: string;
  protocol: Protocol;
  baseURL: string;
  apiKey: string;
  model: string;
  /** 只用本地检索，不调用任何大模型 */
  localOnly: boolean;
}

interface Actions {
  update: (patch: Partial<ModelSettings>) => void;
  clear: () => void;
}

export const DEFAULT_SETTINGS: ModelSettings = {
  enabled: false,
  presetId: 'openai',
  protocol: 'openai',
  baseURL: 'https://api.openai.com/v1',
  apiKey: '',
  model: '',
  localOnly: false,
};

export const useSettingsStore = create<ModelSettings & Actions>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      update: (patch) => set(patch),
      clear: () => set({ ...DEFAULT_SETTINGS }),
    }),
    { name: 'avian-atlas-model', version: 1 },
  ),
);

export function isComplete(s: Pick<ModelSettings, 'baseURL' | 'apiKey' | 'model'>): boolean {
  return /^https?:\/\/\S+$/.test(s.baseURL.trim()) && s.apiKey.trim().length >= 8 && s.model.trim().length > 0;
}

/** 请求头里只能放 ASCII，所以先转成 UTF-8 再做 base64 */
function toBase64(text: string): string {
  let bin = '';
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** 需要带上用户模型配置时返回请求头，否则返回空对象 */
export function modelHeaders(s: ModelSettings = useSettingsStore.getState()): Record<string, string> {
  if (!s.enabled || s.localOnly || !isComplete(s)) return {};
  const payload = { protocol: s.protocol, baseURL: s.baseURL.trim(), apiKey: s.apiKey.trim(), model: s.model.trim() };
  return { [MODEL_HEADER]: toBase64(JSON.stringify(payload)) };
}

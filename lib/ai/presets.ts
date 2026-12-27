/**
 * 模型服务商预设。绝大多数服务商（OpenAI、DeepSeek、通义千问、智谱、Kimi、豆包、
 * 硅基流动、OpenRouter 以及各类中转站）都提供 OpenAI 兼容接口；Claude 另有原生的 Messages 协议。
 * 这里只是“填表助手”：用户仍可以改成任意地址和模型名。
 */
import type { Protocol } from './clientConfig';

export interface ProviderPreset {
  id: string;
  label: { zh: string; en: string };
  protocol: Protocol;
  baseURL: string;
  /** 模型名示例，只作输入提示 */
  modelHint: string;
  /** 常用模型下拉选项。vision：true 支持图片输入，false 只支持文字，不写表示未确认 */
  models?: ModelOption[];
}

export interface ModelOption {
  id: string;
  vision?: boolean;
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  { id: 'openai', label: { zh: 'OpenAI（GPT）', en: 'OpenAI (GPT)' }, protocol: 'openai', baseURL: 'https://api.openai.com/v1', modelHint: 'gpt-6.2', models: [{ id: 'gpt-6.2' }, { id: 'gpt-6' }] },
  { id: 'anthropic', label: { zh: 'Anthropic（Claude）', en: 'Anthropic (Claude)' }, protocol: 'anthropic', baseURL: 'https://api.anthropic.com/v1', modelHint: 'claude-sonnet-5-5', models: [{ id: 'claude-sonnet-5-5', vision: true }, { id: 'claude-opus-5-5', vision: true }, { id: 'claude-haiku-5-5', vision: true }] },
  { id: 'deepseek', label: { zh: 'DeepSeek', en: 'DeepSeek' }, protocol: 'openai', baseURL: 'https://api.deepseek.com/v1', modelHint: 'deepseek-flash', models: [{ id: 'deepseek-flash', vision: true }, { id: 'deepseek-v4-pro', vision: false }] },
  { id: 'qwen', label: { zh: '通义千问（阿里云百炼）', en: 'Qwen (Alibaba Bailian)' }, protocol: 'openai', baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1', modelHint: 'qwen3.7-plus', models: [{ id: 'qwen3.7-plus' }, { id: 'qwen4-max' }, { id: 'qwen3.8-flash' }, { id: 'qwen3.8-omni-flash' }] },
  { id: 'zhipu', label: { zh: '智谱 GLM', en: 'Zhipu GLM' }, protocol: 'openai', baseURL: 'https://open.bigmodel.cn/api/paas/v4', modelHint: 'glm-5.3-flash', models: [{ id: 'glm-5.3' }, { id: 'glm-5.3-flash' }, { id: 'glm-4.7-flash' }, { id: 'glm-5v-turbo', vision: true }, { id: 'glm-4.6v-flash', vision: true }] },
  { id: 'moonshot', label: { zh: 'Kimi（月之暗面）', en: 'Kimi (Moonshot)' }, protocol: 'openai', baseURL: 'https://api.moonshot.cn/v1', modelHint: 'kimi-k3', models: [{ id: 'kimi-k3', vision: true }, { id: 'kimi-k3.1-pro', vision: true }] },
  { id: 'doubao', label: { zh: '豆包（火山方舟）', en: 'Doubao (Volcano Ark)' }, protocol: 'openai', baseURL: 'https://ark.cn-beijing.volces.com/api/v3', modelHint: 'doubao-seed-1-6' },
  { id: 'siliconflow', label: { zh: '硅基流动', en: 'SiliconFlow' }, protocol: 'openai', baseURL: 'https://api.siliconflow.cn/v1', modelHint: 'Qwen/Qwen2.5-72B-Instruct' },
  { id: 'openrouter', label: { zh: 'OpenRouter', en: 'OpenRouter' }, protocol: 'openai', baseURL: 'https://openrouter.ai/api/v1', modelHint: 'openai/gpt-4o-mini' },
  { id: 'custom-openai', label: { zh: '自定义 · OpenAI 兼容（中转站等）', en: 'Custom · OpenAI-compatible' }, protocol: 'openai', baseURL: '', modelHint: '' },
  { id: 'custom-anthropic', label: { zh: '自定义 · Claude 协议', en: 'Custom · Claude protocol' }, protocol: 'anthropic', baseURL: '', modelHint: '' },
];

export function presetById(id: string): ProviderPreset | undefined {
  return PROVIDER_PRESETS.find((p) => p.id === id);
}

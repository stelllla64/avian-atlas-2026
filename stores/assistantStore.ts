import { create } from 'zustand';
import type { ChatAction } from '@/lib/data/search';
import type { ChatCitation, ChatStep } from '@/lib/ai/events';

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  /** 回答过程：依次调用了哪些工具 */
  steps?: ChatStep[];
  /** 回答里 [1] [2] 对应的资料段落 */
  citations?: ChatCitation[];
  speciesIds?: string[];
  actions?: ChatAction[];
  mode?: 'local' | 'llm';
  model?: string;
  retrieval?: 'hybrid' | 'keyword' | 'vector';
  /** 正在流式输出，尚未结束 */
  streaming?: boolean;
  observations?:{id:string;months:number[];counts:number[];canMap:boolean;gbifKey:number};
  error?: boolean;
}

interface AssistantState {
  panelOpen: boolean;
  messages: AssistantMessage[];
  loading: boolean;
}

interface AssistantActions {
  togglePanel: () => void;
  /** 追加一条消息并返回它的 id */
  addMessage: (msg: Omit<AssistantMessage, 'id' | 'timestamp'>) => string;
  setLoading: (b: boolean) => void;
  updateMessage: (id: string, partial: Partial<AssistantMessage> | ((m: AssistantMessage) => Partial<AssistantMessage>)) => void;
  updateLastMessage: (partial: Partial<AssistantMessage>) => void;
  clearMessages: () => void;
}

export const useAssistantStore = create<AssistantState & AssistantActions>((set) => ({
  panelOpen: false,
  messages: [],
  loading: false,

  togglePanel: () => set((s) => ({ panelOpen: !s.panelOpen })),

  addMessage: (msg) => {
    const id = Math.random().toString(36).slice(2);
    set((s) => ({ messages: [...s.messages, { ...msg, id, timestamp: Date.now() }] }));
    return id;
  },

  setLoading: (loading) => set({ loading }),

  updateMessage: (id, partial) =>
    set((s) => ({
      messages: s.messages.map((m) => (m.id === id ? { ...m, ...(typeof partial === 'function' ? partial(m) : partial) } : m)),
    })),

  updateLastMessage: (partial) =>
    set((s) => ({
      messages: s.messages.length
        ? [...s.messages.slice(0, -1), { ...s.messages[s.messages.length - 1], ...partial }]
        : s.messages,
    })),

  clearMessages: () => set({ messages: [], loading: false }),
}));

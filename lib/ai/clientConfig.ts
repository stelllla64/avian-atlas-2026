/** 浏览器和服务器共用的常量，不引入任何只在服务器可用的模块 */
export const MODEL_HEADER = 'x-avian-model';
export const PROTOCOLS = ['openai', 'anthropic'] as const;
export type Protocol = (typeof PROTOCOLS)[number];

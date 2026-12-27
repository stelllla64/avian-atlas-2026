#!/usr/bin/env node
/**
 * 羽迹 MCP 服务的启动入口（标准输入输出方式）。
 * 用法：node mcp/server.mjs
 * 客户端可能从任意目录启动本文件，所以先切换到项目根目录，再加载 TypeScript 源码。
 */
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);

// 标准输出只能用来传输协议消息，其他日志一律改到标准错误
console.log = console.error;
console.info = console.error;
console.warn = console.error;

// 按项目的 tsconfig.json 加载源码，这样 "@/..." 路径别名才能解析
const { tsImport } = await import('tsx/esm/api');
await tsImport(pathToFileURL(join(root, 'mcp', 'main.mts')).href, {
  parentURL: import.meta.url,
  tsconfig: join(root, 'tsconfig.json'),
});

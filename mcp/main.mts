import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createAtlasServer, MCP_NAME, MCP_VERSION } from '../lib/mcp/server.ts';

const server = createAtlasServer();
await server.connect(new StdioServerTransport());
console.error(`${MCP_NAME} MCP server ${MCP_VERSION} ready (stdio)`);

const stop = async () => {
  await server.close().catch(() => {});
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

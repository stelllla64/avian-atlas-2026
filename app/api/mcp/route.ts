import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { clientIp, LIMITS, rateLimit, tooMany } from '@/lib/ai/rateLimit';
import { createAtlasServer } from '@/lib/mcp/server';

/**
 * POST /api/mcp：MCP 服务的网络接入点（Streamable HTTP，无状态）。
 * 每个请求新建一个服务实例，处理完就丢弃；只提供只读工具，并按 IP 限流。
 */
export async function POST(request: Request) {
  const limit = rateLimit('mcp:' + clientIp(request), LIMITS.mcp);
  if (!limit.ok) return tooMany(limit, 'en');

  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > 64 * 1024) return Response.json({ error: 'request too large' }, { status: 413 });

  const server = createAtlasServer();
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  try {
    await server.connect(transport);
    const res = await transport.handleRequest(request);
    const headers = new Headers(res.headers);
    headers.set('X-RateLimit-Remaining', String(limit.remaining));
    headers.set('Cache-Control', 'no-store');
    return new Response(res.body, { status: res.status, headers });
  } catch (err) {
    console.error('mcp request failed:', err instanceof Error ? err.name : 'unknown');
    return Response.json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null }, { status: 500 });
  } finally {
    // 响应已经生成完毕（JSON 模式），可以关闭本次的服务实例
    void server.close().catch(() => {});
  }
}

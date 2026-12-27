/**
 * 按 IP 的滑动窗口限流。数据只放在当前服务进程内存里，
 * 适合单机部署和比赛演示；多实例部署时应换成 Redis 等共享存储。
 */
const buckets = new Map<string, number[]>();
let lastSweep = 0;

export interface LimitResult {
  ok: boolean;
  remaining: number;
  retryAfter: number; // 秒
}

export function rateLimit(key: string, limit: number, windowMs = 60_000): LimitResult {
  const now = Date.now();
  if (now - lastSweep > windowMs) {
    // 定期清掉过期记录，避免内存一直增长
    for (const [k, list] of buckets) if (!list.length || now - list[list.length - 1] > windowMs) buckets.delete(k);
    lastSweep = now;
  }
  const list = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= limit) {
    buckets.set(key, list);
    return { ok: false, remaining: 0, retryAfter: Math.ceil((windowMs - (now - list[0])) / 1000) };
  }
  list.push(now);
  buckets.set(key, list);
  return { ok: true, remaining: limit - list.length, retryAfter: 0 };
}

/** 取客户端 IP：优先反向代理头，本地开发时退回固定值 */
export function clientIp(request: Request): string {
  const fwd = request.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return request.headers.get('x-real-ip') ?? 'local';
}

/** 每分钟请求上限，与项目计划一致 */
export const LIMITS = { chat: 20, identify: 5, explain: 20, settingsTest: 6, mcp: 60, status: 60 } as const;

export function tooMany(r: LimitResult, locale: 'zh' | 'en' = 'zh') {
  return Response.json(
    { error: 'rate limited', message: locale === 'zh' ? '请求太频繁了，请 ' + r.retryAfter + ' 秒后再试。' : 'Too many requests. Try again in ' + r.retryAfter + 's.' },
    { status: 429, headers: { 'Retry-After': String(r.retryAfter) } },
  );
}

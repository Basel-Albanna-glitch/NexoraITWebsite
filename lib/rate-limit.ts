// Simple per-visitor rate limit (in memory: resets on restart, per server instance).
export function rateLimiter(max: number, windowMs = 10 * 60 * 1000) {
  const hits = new Map<string, number[]>();
  return (who: string) => {
    const now = Date.now();
    const recent = (hits.get(who) ?? []).filter((t) => now - t < windowMs);
    recent.push(now);
    hits.set(who, recent);
    return recent.length > max;
  };
}

export const clientIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";

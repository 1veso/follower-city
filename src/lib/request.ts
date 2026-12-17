export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  const raw = forwarded?.split(",")[0]?.trim() || req.headers.get("x-real-ip")?.trim() || "local";
  const cleaned = raw.replace(/[^0-9a-fA-F:.]/g, "").slice(0, 64);
  return cleaned || "unknown";
}

export function sameOriginOrBrowserless(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  const hostHeader = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!hostHeader) return false;
  const host = hostHeader.split(",")[0]?.trim();
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

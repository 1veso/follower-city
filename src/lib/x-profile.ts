/** Profile image hosts X actually serves. Anything else is dropped. */
export function safeAvatar(url: string | null | undefined): string | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (parsed.hostname !== "pbs.twimg.com" && parsed.hostname !== "abs.twimg.com") return null;
  if (parsed.username || parsed.password) return null;
  return parsed.toString();
}

/** Prefer the larger X variant when the URL is still on an allowed host. */
export function displayAvatar(url: string | null | undefined): string | null {
  const safe = safeAvatar(url);
  if (!safe) return null;
  const larger = safe.replace("_normal.", "_400x400.");
  return safeAvatar(larger) ?? safe;
}

export function cleanProfileName(value: string | null | undefined, fallback: string): string {
  const cleaned = (value ?? "")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

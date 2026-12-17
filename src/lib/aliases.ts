/**
 * Old spellings that must keep pointing at a house. They are not free to claim.
 * aeternitaxnex was the seeded founder handle; the live X username is AeternitasNex.
 */
const HANDLE_ALIASES: Record<string, { handle: string; display: string }> = {
  aeternitaxnex: { handle: "aeternitasnex", display: "AeternitasNex" },
};

export function aliasTarget(handle: string): { handle: string; display: string } | null {
  return HANDLE_ALIASES[handle] ?? null;
}

/** Permanent redirect for a reserved spelling, or null when the path is not an alias. */
export function aliasRedirectPath(pathname: string): string | null {
  const match = pathname.match(/^\/(?:@|house\/)([A-Za-z0-9_]{1,15})\/?$/);
  const raw = match?.[1];
  if (!raw) return null;
  const target = aliasTarget(raw.toLowerCase());
  if (!target) return null;
  return `/@${target.display}`;
}

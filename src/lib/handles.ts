const HANDLE_RE = /^[A-Za-z0-9_]{1,15}$/;

export type HandleResult =
  | { ok: true; handle: string; display: string }
  | { ok: false; error: string };

/**
 * X-style handle: optional leading @, letters, numbers, underscore, 15 max.
 * `handle` is the case-insensitive key. `display` keeps the casing they typed.
 */
export function normalizeHandle(input: unknown): HandleResult {
  if (typeof input !== "string") {
    return { ok: false, error: "Enter a handle." };
  }
  const trimmed = input.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: "Enter a handle." };
  }
  if (trimmed.length > 32) {
    return { ok: false, error: "That handle is too long." };
  }
  const withoutAt = trimmed.startsWith("@") ? trimmed.slice(1).trim() : trimmed;
  if (!HANDLE_RE.test(withoutAt)) {
    return {
      ok: false,
      error: "Use letters, numbers, or underscores. 15 characters max.",
    };
  }
  return { ok: true, handle: withoutAt.toLowerCase(), display: withoutAt };
}

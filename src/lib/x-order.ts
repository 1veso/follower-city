import { normalizeHandle } from "./handles";

function freshDisplays(usernames: string[], known: Set<string>, stopAtKnown: boolean): string[] {
  const fresh: string[] = [];
  const seen = new Set<string>();
  for (const name of usernames) {
    const parsed = normalizeHandle(name);
    if (!parsed.ok) continue;
    if (known.has(parsed.handle)) {
      if (stopAtKnown) break;
      continue;
    }
    if (seen.has(parsed.handle)) continue;
    seen.add(parsed.handle);
    fresh.push(parsed.display);
  }
  fresh.reverse();
  return fresh;
}

/**
 * X lists followers newest-first. Reverse a backfill window so the oldest
 * person in that window receives the earlier lot.
 */
export function grantsFromBackfill(usernamesNewestFirst: string[], known: Set<string>): string[] {
  return freshDisplays(usernamesNewestFirst, known, false);
}

/**
 * New followers sit at the head of the list. Stop at the first handle already
 * in the city, then reverse so the earlier of those new follows gets the next lot.
 */
export function grantsFromIncremental(usernamesNewestFirst: string[], known: Set<string>): string[] {
  return freshDisplays(usernamesNewestFirst, known, true);
}

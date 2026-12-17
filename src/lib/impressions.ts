export type ViewState = {
  /** When the placement most recently became visible, or null if it is off screen. */
  since: number | null;
  counted: boolean;
};

export type ImpressionDecision = {
  count: boolean;
  next: ViewState;
};

/**
 * An impression counts once a placement has stayed in view for `minMs`.
 * Looking away resets the timer. A counted view stays counted until the
 * caller drops the state (a new campaign, or a new page load).
 */
export function noteVisibility(state: ViewState | undefined, visible: boolean, now: number, minMs = 1000): ImpressionDecision {
  const current: ViewState = state ?? { since: null, counted: false };
  if (!visible) {
    if (current.since == null) return { count: false, next: current };
    return { count: false, next: { since: null, counted: current.counted } };
  }
  if (current.counted) return { count: false, next: current };
  const since = current.since ?? now;
  if (now - since >= minMs) {
    return { count: true, next: { since, counted: true } };
  }
  return { count: false, next: { since, counted: false } };
}

/** A gap this long means the tab was hidden. Don't count that time as viewing. */
export function stalled(dtMs: number): boolean {
  return dtMs > 400;
}

/**
 * Upstream 429/403 triage (ported from pi-bansos `extensions/upstream-health.ts`).
 *
 * Free lanes answer unrelated problems with the same-looking errors, and
 * conflating them is the classic misdiagnosis:
 *
 * - `429 "The inference service is overloaded"` — transient load shedding.
 *   Retry the same request in place; never park the model in a quota cooldown.
 * - `429 FreeUsageLimitError` / "Rate limit exceeded" — QUOTA. The budget is
 *   spent; cooldown the model and fail over (or hop the WARP /64).
 * - `403 "…abusive traffic from this IP"` — EGRESS IP flagged. Backoff cannot
 *   fix it; switch egress (WARP hop or relay) instead.
 * - `403 FreeTierError` "…can only be used from within OpenCode" — SHAPE GATE.
 *   Deterministic fingerprint rejection: no cooldown, same failure everywhere.
 */

export type UpstreamErrorKind =
  | "overload"
  | "quota"
  | "ip-flagged"
  | "shape-gate"
  | "other";

export function classifyUpstreamError(status: number, body: string): UpstreamErrorKind {
  const text = body ?? "";
  if (status === 403 && /abusive traffic/i.test(text)) return "ip-flagged";
  if (status === 403 && /FreeTierError/i.test(text)) return "shape-gate";
  if (status === 429 && /\boverloaded\b/i.test(text)) return "overload";
  if (status === 429) return "quota";
  if (/FreeUsageLimitError|Free usage limit|rate_limit_error|Rate limit exceeded/i.test(text)) {
    return "quota";
  }
  return "other";
}

export function isTransientOverload(status: number, body: string): boolean {
  return classifyUpstreamError(status, body) === "overload";
}

/** In-place overload retries: 8 attempts, 800 → 4000 ms backoff (pi-bansos). */
export const MAX_OVERLOAD_RETRIES = 8;

export function overloadBackoffMs(attempt: number): number {
  return Math.min(800 * 2 ** Math.max(0, attempt), 4_000);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

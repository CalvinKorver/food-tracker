/** Set by Railway's edge to the address that opened the connection. */
export const CLIENT_IP_HEADER = "x-real-ip";

const WINDOW_MS = 60_000;
const MAX_KEYS = 10_000;
const hits = new Map<string, { count: number; resetAt: number }>();

/**
 * True once an address makes more than `max` calls to `action` in a minute.
 * Covers the /api/v1 auth routes, which bypass Better Auth's own rate limiter.
 * In memory, like Better Auth's, so each server instance counts separately.
 */
export function rateLimited(
  request: Request,
  action: string,
  max: number,
  now = Date.now(),
): boolean {
  const key = `${action}:${request.headers.get(CLIENT_IP_HEADER) ?? "unknown"}`;
  const entry = hits.get(key);
  if (entry && now < entry.resetAt) return ++entry.count > max;

  if (hits.size >= MAX_KEYS) {
    for (const [k, v] of hits) if (now >= v.resetAt) hits.delete(k);
    if (hits.size >= MAX_KEYS) hits.clear();
  }
  hits.set(key, { count: 1, resetAt: now + WINDOW_MS });
  return false;
}

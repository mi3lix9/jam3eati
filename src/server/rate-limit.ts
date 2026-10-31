import { getRequestHeaders } from "@tanstack/react-start/server"

const hits = new Map<string, number[]>()

/**
 * Client IP as set by the Cloudflare Tunnel (or another reverse proxy). Keep in
 * sync with advanced.ipAddress in auth.ts.
 */
export function clientIp(): string {
  const headers = getRequestHeaders()
  const cloudflare = headers.get("cf-connecting-ip")?.trim()
  if (cloudflare) return cloudflare
  const forwarded = headers.get("x-forwarded-for")
  return forwarded?.split(",")[0]?.trim() || "unknown"
}

/**
 * Sliding-window limiter, in memory (one process, resets on restart).
 * Throws Error("rate_limited") once `key` made `max` calls within `windowMs`.
 */
export function rateLimit(key: string, max: number, windowMs: number): void {
  const now = Date.now()
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
  if (recent.length >= max) {
    hits.set(key, recent)
    throw new Error("rate_limited")
  }
  recent.push(now)
  hits.set(key, recent)
  if (hits.size > 5000) {
    for (const [k, times] of hits) {
      if (times.every((t) => now - t >= windowMs)) hits.delete(k)
    }
  }
}

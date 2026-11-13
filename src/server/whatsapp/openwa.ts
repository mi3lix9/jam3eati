/**
 * Minimal OpenWA client (self-hosted WhatsApp gateway, https://docs.open-wa.org).
 * Configured by OPENWA_URL (base URL including `/api`, e.g.
 * http://openwa:2785/api), OPENWA_API_KEY and OPENWA_SESSION_ID (the UUID of a
 * session in the `ready` state). Without all three, WhatsApp is disabled and
 * `whatsappEnabled()` is false. Server-only: the key never reaches the client.
 *
 * Contract (OpenWA docs 07-api-collection.md, "Messages"):
 *   POST {OPENWA_URL}/sessions/{sessionId}/messages/send-text
 *   X-API-Key: <key>   (OPERATOR role or higher)
 *   { "chatId": "9665XXXXXXXX@c.us", "text": "..." }  ->  201 { messageId, timestamp }
 */
import { normalizeSaudiPhone } from "@/server/domain"

/** OpenWA delays sends to mimic typing (up to 5 s by default). */
const TIMEOUT_MS = 15_000

interface OpenWaConfig {
  /** Without a trailing slash. */
  url: string
  key: string
  sessionId: string
}

function config(): OpenWaConfig | null {
  const url = process.env.OPENWA_URL?.trim().replace(/\/+$/, "")
  const key = process.env.OPENWA_API_KEY?.trim()
  const sessionId = process.env.OPENWA_SESSION_ID?.trim()
  if (!url || !key || !sessionId) return null
  return { url, key, sessionId }
}

export function whatsappEnabled(): boolean {
  return config() !== null
}

/**
 * Saudi phone as typed ("05XXXXXXXX", "+9665…", …) -> WhatsApp chat id
 * "9665XXXXXXXX@c.us" (full international number, digits only).
 * Throws DomainError("invalid_phone") when it is not a Saudi mobile number.
 */
export function toWhatsAppChatId(phone: string): string {
  return `966${normalizeSaudiPhone(phone).slice(1)}@c.us`
}

/** Sends a plain-text WhatsApp message. Throws on any failure (incl. disabled). */
export async function sendWhatsAppText(
  phone: string,
  text: string
): Promise<void> {
  const cfg = config()
  if (!cfg) throw new Error("whatsapp_disabled")
  const chatId = toWhatsAppChatId(phone)
  const res = await fetch(
    `${cfg.url}/sessions/${encodeURIComponent(cfg.sessionId)}/messages/send-text`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": cfg.key },
      body: JSON.stringify({ chatId, text }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }
  )
  if (!res.ok) {
    const body = (await res.text().catch(() => "")).slice(0, 300)
    throw new Error(`openwa send-text: ${res.status} ${body}`)
  }
}

export interface WhatsAppStatus {
  /** All three OPENWA_* variables are set. */
  configured: boolean
  /** GET {OPENWA_URL}/health/ready answered 200 (gateway and its databases up). */
  reachable: boolean
  /**
   * OpenWA session status (`ready` = can send; `qr_ready` = needs linking on
   * the OpenWA side; `disconnected`, `failed`, …); null when unknown.
   */
  session: string | null
  /** WhatsApp number of the linked session, once ready. */
  phone: string | null
  /** Short reason when something is wrong (never contains the API key). */
  error: string | null
}

/**
 * Health check: gateway readiness (public endpoint) and the session's state
 * (needs the API key). Never throws.
 */
export async function getWhatsAppStatus(): Promise<WhatsAppStatus> {
  const cfg = config()
  const status: WhatsAppStatus = {
    configured: cfg !== null,
    reachable: false,
    session: null,
    phone: null,
    error: null,
  }
  if (!cfg) return status
  try {
    const ready = await fetch(`${cfg.url}/health/ready`, {
      signal: AbortSignal.timeout(5_000),
    })
    status.reachable = ready.ok
    if (!ready.ok) {
      status.error = `gateway not ready (${ready.status})`
      return status
    }
    const res = await fetch(
      `${cfg.url}/sessions/${encodeURIComponent(cfg.sessionId)}`,
      {
        headers: { "X-API-Key": cfg.key },
        signal: AbortSignal.timeout(5_000),
      }
    )
    if (!res.ok) {
      status.error = `session lookup failed (${res.status})`
      return status
    }
    const body = (await res.json()) as {
      status?: string
      phone?: string | null
      lastError?: string | null
    }
    status.session = body.status ?? null
    status.phone = body.phone ?? null
    if (body.status !== "ready") {
      status.error = body.lastError ?? `session is ${body.status ?? "unknown"}`
    }
  } catch (error) {
    status.error =
      error instanceof Error && error.name === "TimeoutError"
        ? "gateway timed out"
        : "gateway unreachable"
  }
  return status
}

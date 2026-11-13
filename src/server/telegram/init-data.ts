/**
 * Validates Telegram Mini App `initData`
 * (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app):
 *
 *   secret_key        = HMAC_SHA256(key = "WebAppData", msg = bot_token)
 *   data_check_string = every received field except `hash` (so `signature`
 *                       stays in), sorted by key, "key=value" joined by "\n"
 *   valid             ⇔ hex(HMAC_SHA256(key = secret_key, msg = data_check_string)) == hash
 *
 * Pure (no env, no I/O) so it can be unit-tested with a fake token.
 */
import { createHmac, timingSafeEqual } from "node:crypto"

export interface TelegramInitDataUser {
  id: number
  first_name: string
  last_name?: string
  username?: string
  language_code?: string
}

export interface TelegramInitData {
  user: TelegramInitDataUser
  /** When Telegram signed the data. */
  authDate: Date
  /** `start_param` from a t.me/<bot>/<app>?startapp= link, if any. */
  startParam?: string
}

/** Thrown for any invalid, tampered or expired initData. */
export class InvalidInitDataError extends Error {
  constructor(readonly reason: string) {
    super("invalid_init_data")
  }
}

/** Default freshness window: one day. */
export const INIT_DATA_MAX_AGE_SECONDS = 24 * 60 * 60

/** hex(HMAC_SHA256(secret_key, data_check_string)) for these fields. */
export function signInitData(
  fields: Iterable<[string, string]>,
  botToken: string
): string {
  const dataCheckString = [...fields]
    .filter(([key]) => key !== "hash")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n")
  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest()
  return createHmac("sha256", secretKey).update(dataCheckString).digest("hex")
}

/**
 * Checks the signature and freshness of `initData` (the raw query string from
 * `Telegram.WebApp.initData`) and returns its user. Throws
 * InvalidInitDataError otherwise.
 */
export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  maxAgeSeconds: number = INIT_DATA_MAX_AGE_SECONDS,
  now: Date = new Date()
): TelegramInitData {
  const params = new URLSearchParams(initData)
  const hash = params.get("hash")
  if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) {
    throw new InvalidInitDataError("missing hash")
  }
  const keys = [...params.keys()]
  if (new Set(keys).size !== keys.length) {
    throw new InvalidInitDataError("duplicate field")
  }

  const expected = Buffer.from(signInitData(params.entries(), botToken), "hex")
  const received = Buffer.from(hash.toLowerCase(), "hex")
  if (
    expected.length !== received.length ||
    !timingSafeEqual(expected, received)
  ) {
    throw new InvalidInitDataError("bad hash")
  }

  const authDateSeconds = Number(params.get("auth_date"))
  if (!Number.isInteger(authDateSeconds) || authDateSeconds <= 0) {
    throw new InvalidInitDataError("missing auth_date")
  }
  const ageSeconds = now.getTime() / 1000 - authDateSeconds
  // A little slack for clock skew in the other direction.
  if (ageSeconds > maxAgeSeconds || ageSeconds < -300) {
    throw new InvalidInitDataError("expired")
  }

  const rawUser = params.get("user")
  if (!rawUser) throw new InvalidInitDataError("missing user")
  let user: unknown
  try {
    user = JSON.parse(rawUser)
  } catch {
    throw new InvalidInitDataError("bad user")
  }
  if (
    typeof user !== "object" ||
    user === null ||
    typeof (user as { id?: unknown }).id !== "number" ||
    typeof (user as { first_name?: unknown }).first_name !== "string"
  ) {
    throw new InvalidInitDataError("bad user")
  }

  return {
    user: user as TelegramInitDataUser,
    authDate: new Date(authDateSeconds * 1000),
    startParam: params.get("start_param") ?? undefined,
  }
}

import { createHmac } from "node:crypto"
import { describe, expect, test } from "bun:test"

import { InvalidInitDataError, verifyTelegramInitData } from "./init-data"

const TOKEN = "123456:TEST-token"
const NOW = new Date("2026-11-13T12:00:00Z")
const NOW_SECONDS = Math.floor(NOW.getTime() / 1000)
const USER = {
  id: 987654321,
  first_name: "Sara",
  username: "sara",
  language_code: "ar",
}

/** Signs fields the way Telegram does (independent of the code under test). */
function sign(values: Record<string, string>, token = TOKEN): string {
  const dataCheckString = Object.keys(values)
    .sort()
    .map((key) => `${key}=${values[key]}`)
    .join("\n")
  const secret = createHmac("sha256", "WebAppData").update(token).digest()
  const hash = createHmac("sha256", secret)
    .update(dataCheckString)
    .digest("hex")
  return new URLSearchParams({ ...values, hash }).toString()
}

function fields(overrides: Record<string, string> = {}) {
  return {
    query_id: "AAHdF6IQAAAAAN0XohDhrOrc",
    user: JSON.stringify(USER),
    auth_date: String(NOW_SECONDS - 60),
    signature: "c2lnbmF0dXJl",
    ...overrides,
  }
}

function reasonOf(fn: () => unknown): string | undefined {
  try {
    fn()
  } catch (error) {
    if (error instanceof InvalidInitDataError) return error.reason
    throw error
  }
  return undefined
}

describe("verifyTelegramInitData", () => {
  test("accepts correctly signed data (signature field included in the check)", () => {
    const result = verifyTelegramInitData(sign(fields()), TOKEN, undefined, NOW)
    expect(result.user).toEqual(USER)
    expect(result.authDate.getTime()).toBe((NOW_SECONDS - 60) * 1000)
    expect(result.startParam).toBeUndefined()
  })

  test("returns start_param", () => {
    const data = sign(fields({ start_param: "circle_1" }))
    expect(verifyTelegramInitData(data, TOKEN, undefined, NOW).startParam).toBe(
      "circle_1"
    )
  })

  test("throws invalid_init_data as the error message", () => {
    expect(() => verifyTelegramInitData("", TOKEN)).toThrow("invalid_init_data")
  })

  test("rejects missing hash", () => {
    const data = new URLSearchParams(fields()).toString()
    expect(reasonOf(() => verifyTelegramInitData(data, TOKEN))).toBe(
      "missing hash"
    )
  })

  test("rejects a different bot token", () => {
    const data = sign(fields(), "999:OTHER")
    expect(
      reasonOf(() => verifyTelegramInitData(data, TOKEN, undefined, NOW))
    ).toBe("bad hash")
  })

  test("rejects a tampered user", () => {
    const params = new URLSearchParams(sign(fields()))
    params.set("user", JSON.stringify({ ...USER, id: 1 }))
    expect(
      reasonOf(() =>
        verifyTelegramInitData(params.toString(), TOKEN, undefined, NOW)
      )
    ).toBe("bad hash")
  })

  test("rejects a removed field", () => {
    const params = new URLSearchParams(sign(fields()))
    params.delete("signature")
    expect(
      reasonOf(() =>
        verifyTelegramInitData(params.toString(), TOKEN, undefined, NOW)
      )
    ).toBe("bad hash")
  })

  test("rejects duplicated fields", () => {
    const data = `${sign(fields())}&user=${encodeURIComponent(JSON.stringify({ ...USER, id: 1 }))}`
    expect(
      reasonOf(() => verifyTelegramInitData(data, TOKEN, undefined, NOW))
    ).toBe("duplicate field")
  })

  test("rejects expired data", () => {
    const data = sign(fields({ auth_date: String(NOW_SECONDS - 86_401) }))
    expect(
      reasonOf(() => verifyTelegramInitData(data, TOKEN, undefined, NOW))
    ).toBe("expired")
    expect(verifyTelegramInitData(data, TOKEN, 2 * 86_400, NOW).user.id).toBe(
      USER.id
    )
  })

  test("rejects data from the future", () => {
    const data = sign(fields({ auth_date: String(NOW_SECONDS + 3600) }))
    expect(
      reasonOf(() => verifyTelegramInitData(data, TOKEN, undefined, NOW))
    ).toBe("expired")
  })

  test("rejects signed data without a user", () => {
    const { user: _user, ...rest } = fields()
    expect(
      reasonOf(() => verifyTelegramInitData(sign(rest), TOKEN, undefined, NOW))
    ).toBe("missing user")
  })

  test("rejects a malformed user", () => {
    const data = sign(fields({ user: '{"first_name":"x"}' }))
    expect(
      reasonOf(() => verifyTelegramInitData(data, TOKEN, undefined, NOW))
    ).toBe("bad user")
  })
})

/**
 * Minimal Telegram Bot API client (https://core.telegram.org/bots/api, 10.4).
 * Configured by TELEGRAM_BOT_TOKEN; without it Telegram is disabled and
 * `telegramEnabled()` is false. Server-only: the token never reaches the client.
 */

const API_ROOT = process.env.TELEGRAM_API_ROOT ?? "https://api.telegram.org"

export function telegramToken(): string | null {
  return process.env.TELEGRAM_BOT_TOKEN?.trim() || null
}

export function telegramEnabled(): boolean {
  return telegramToken() !== null
}

/**
 * Network errors from fetch carry the request URL, which contains the bot
 * token. Replace them with an error that only names the method; keep an
 * AbortError recognisable so pollers can stop quietly.
 */
function sanitized(method: string, error: unknown): Error {
  const name = error instanceof Error ? error.name : "Error"
  const code =
    error instanceof Error && "code" in error ? String(error.code) : undefined
  const clean = new Error(`telegram ${method}: network error (${code ?? name})`)
  clean.name = name === "AbortError" || name === "TimeoutError" ? name : "Error"
  return clean
}

export class TelegramError extends Error {
  constructor(
    readonly method: string,
    readonly code: number,
    readonly description: string,
    /** Seconds to wait, from parameters.retry_after on 429. */
    readonly retryAfter?: number
  ) {
    super(`telegram ${method}: ${code} ${description}`)
  }
}

/**
 * Calls a Bot API method. `params` is sent as JSON, or as multipart when it
 * contains a File/Blob (then nested objects are JSON-encoded per field).
 * Throws TelegramError on `ok: false`, Error("telegram_disabled") without a token.
 */
export async function tg<T = unknown>(
  method: string,
  params: Record<string, unknown> = {},
  init?: { signal?: AbortSignal }
): Promise<T> {
  const token = telegramToken()
  if (!token) throw new Error("telegram_disabled")
  const url = `${API_ROOT}/bot${token}/${method}`
  const hasFile = Object.values(params).some((v) => v instanceof Blob)
  let body: BodyInit
  const headers: Record<string, string> = {}
  if (hasFile) {
    const form = new FormData()
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null) continue
      if (value instanceof Blob) form.append(key, value)
      else if (typeof value === "object")
        form.append(key, JSON.stringify(value))
      else form.append(key, String(value))
    }
    body = form
  } else {
    headers["content-type"] = "application/json"
    body = JSON.stringify(params)
  }
  let res: Response
  try {
    res = await fetch(url, {
      method: "POST",
      headers,
      body,
      signal: init?.signal,
    })
  } catch (error) {
    throw sanitized(method, error)
  }
  const json = (await res.json().catch(() => ({
    ok: false,
    description: `invalid response (${res.status})`,
  }))) as {
    ok: boolean
    result?: T
    error_code?: number
    description?: string
    parameters?: { retry_after?: number }
  }
  if (!json.ok) {
    throw new TelegramError(
      method,
      json.error_code ?? res.status,
      json.description ?? "unknown error",
      json.parameters?.retry_after
    )
  }
  return json.result as T
}

export interface BotInfo {
  id: number
  username: string
  first_name: string
}

let botInfo: Promise<BotInfo> | null = null

/** getMe, cached for the life of the process (bot username for t.me links). */
export function getBotInfo(): Promise<BotInfo> {
  botInfo ??= tg<BotInfo>("getMe").catch((error: unknown) => {
    botInfo = null
    throw error
  })
  return botInfo
}

/** Downloads a file the user sent (photo/document) as a File, via getFile. */
export async function downloadTelegramFile(
  fileId: string,
  name: string,
  type: string
): Promise<File> {
  const token = telegramToken()
  if (!token) throw new Error("telegram_disabled")
  const info = await tg<{ file_path?: string }>("getFile", { file_id: fileId })
  if (!info.file_path) throw new Error("invalid_file")
  let res: Response
  try {
    res = await fetch(`${API_ROOT}/file/bot${token}/${info.file_path}`)
  } catch (error) {
    throw sanitized("getFile download", error)
  }
  if (!res.ok) throw new Error("invalid_file")
  return new File([await res.arrayBuffer()], name, { type })
}

/**
 * The Telegram bot: long-polls getUpdates and hands each update to
 * handlers.ts until `signal` aborts. Runs in the worker process
 * (scripts/worker.ts), never in the web server.
 */
import { tg, TelegramError } from "./api"
import { appUrl } from "./keyboards"
import { handleUpdate } from "./handlers"
import type { TgUpdate } from "./types"

const ALLOWED_UPDATES = ["message", "callback_query", "widget_query"]
const POLL_TIMEOUT_SECONDS = 30
const MAX_BACKOFF_MS = 30_000

const COMMANDS = {
  ar: [
    { command: "start", description: "القائمة الرئيسية وربط الحساب" },
    { command: "status", description: "حالة جمعياتي" },
    { command: "pay", description: "إرسال إيصال دفع" },
    { command: "pending", description: "طلبات المراجعة (للمدير)" },
    { command: "help", description: "المساعدة" },
    { command: "unlink", description: "فك ربط الحساب" },
  ],
  en: [
    { command: "start", description: "Main menu and account linking" },
    { command: "status", description: "My circles" },
    { command: "pay", description: "Send a payment receipt" },
    { command: "pending", description: "Pending reviews (managers)" },
    { command: "help", description: "Help" },
    { command: "unlink", description: "Unlink this account" },
  ],
}

/** Reads `aborted` fresh (TypeScript narrows it inside loops). */
function isAborted(signal: AbortSignal): boolean {
  return signal.aborted
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve()
    const timer = setTimeout(done, ms)
    function done() {
      clearTimeout(timer)
      signal.removeEventListener("abort", done)
      resolve()
    }
    signal.addEventListener("abort", done)
  })
}

/** One-time setup; failures are logged, never fatal. */
async function setup(signal: AbortSignal): Promise<void> {
  const steps: Array<[string, () => Promise<unknown>]> = [
    ["deleteWebhook", () => tg("deleteWebhook", {}, { signal })],
    [
      "setMyCommands",
      () => tg("setMyCommands", { commands: COMMANDS.ar }, { signal }),
    ],
    [
      "setMyCommands(en)",
      () =>
        tg(
          "setMyCommands",
          { commands: COMMANDS.en, language_code: "en" },
          { signal }
        ),
    ],
  ]
  const url = appUrl()
  if (url) {
    steps.push([
      "setChatMenuButton",
      () =>
        tg(
          "setChatMenuButton",
          {
            menu_button: {
              type: "web_app",
              text: "Jam3eati",
              web_app: { url },
            },
          },
          { signal }
        ),
    ])
  }
  for (const [name, run] of steps) {
    try {
      await run()
    } catch (error) {
      if (signal.aborted) return
      console.error(`telegram: ${name} failed`, error)
    }
  }
}

export async function startTelegramBot(signal: AbortSignal): Promise<void> {
  await setup(signal)
  let offset = 0
  let failures = 0
  console.log("telegram: bot polling started")
  while (!signal.aborted) {
    try {
      const updates = await tg<TgUpdate[]>(
        "getUpdates",
        {
          offset,
          timeout: POLL_TIMEOUT_SECONDS,
          allowed_updates: ALLOWED_UPDATES,
        },
        { signal }
      )
      failures = 0
      for (const update of updates) {
        offset = update.update_id + 1
        try {
          await handleUpdate(update)
        } catch (error) {
          console.error("telegram: update failed", update.update_id, error)
        }
      }
    } catch (error) {
      if (isAborted(signal)) break
      failures++
      const wait =
        error instanceof TelegramError && error.retryAfter
          ? error.retryAfter * 1000
          : Math.min(MAX_BACKOFF_MS, 1000 * 2 ** Math.min(failures, 5))
      console.error(`telegram: polling failed, retry in ${wait}ms`, error)
      await sleep(wait, signal)
    }
  }
  console.log("telegram: bot polling stopped")
}

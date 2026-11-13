/**
 * Background worker: the Telegram bot (long polling, so no public webhook is
 * needed) and the scheduled payment reminders. Runs as its own container from
 * the app image (`bun dist/worker.js`, service "worker" in the compose files),
 * sharing the SQLite volume with the web app. Locally: `bun run worker`.
 */
import { startReminders } from "@/server/notify/reminders"
import { telegramEnabled } from "@/server/telegram/api"
import { startTelegramBot } from "@/server/telegram/bot"

const controller = new AbortController()
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => controller.abort())
}

const tasks: Array<Promise<void>> = [startReminders(controller.signal)]
if (telegramEnabled()) tasks.push(startTelegramBot(controller.signal))
else console.warn("TELEGRAM_BOT_TOKEN not set: Telegram bot disabled")

const results = await Promise.allSettled(tasks)
for (const r of results) {
  if (r.status === "rejected") console.error("worker task failed", r.reason)
}
process.exit(results.some((r) => r.status === "rejected") ? 1 : 0)

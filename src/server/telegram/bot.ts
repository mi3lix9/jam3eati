/**
 * STUB — implemented by the Telegram bot slice. Runs in the worker process
 * (scripts/worker.ts), never in the web server: long-polls getUpdates and
 * handles messages, callback queries and widget queries until `signal` aborts.
 */
export async function startTelegramBot(signal: AbortSignal): Promise<void> {
  await Promise.resolve(signal)
}

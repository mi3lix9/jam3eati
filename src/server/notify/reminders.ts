/**
 * STUB — implemented by the notifications slice. Runs in the worker process
 * (scripts/worker.ts): periodically emits reminder_* events for the 27th–5th
 * collection window, deduplicated through the reminder_log table.
 */
export async function startReminders(signal: AbortSignal): Promise<void> {
  await Promise.resolve(signal)
}

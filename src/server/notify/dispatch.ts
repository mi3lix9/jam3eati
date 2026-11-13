import type { NotificationEvent } from "./events"

/**
 * STUB — implemented by the notifications slice: resolve recipients, render
 * per-locale text, deliver over Telegram (src/server/telegram/deliver.ts) and
 * WhatsApp (OpenWA) according to each recipient's settings.
 */
export async function dispatch(event: NotificationEvent): Promise<void> {
  if (process.env.NODE_ENV !== "production") {
    console.log("[notify]", event)
  }
}

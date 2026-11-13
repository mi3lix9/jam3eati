import type { NotificationEvent } from "@/server/notify/events"
import type { NotificationLocale } from "@/db/schema"

import { tg } from "./api"

export interface TelegramDelivery {
  chatId: string
  locale: NotificationLocale
  /** Plain-text rendering from the notifications slice (always present). */
  text: string
  event: NotificationEvent
  recipientRole: "admin" | "member"
}

/**
 * Delivers one notification to a linked Telegram chat. The dispatcher calls
 * this; the bot slice may enrich it (receipt photo with approve/reject
 * buttons for managers, status widget for members). Must throw on failure so
 * the dispatcher can log it.
 *
 * Default: plain sendMessage with `text`.
 */
export async function deliverTelegram(d: TelegramDelivery): Promise<void> {
  await tg("sendMessage", { chat_id: d.chatId, text: d.text })
}

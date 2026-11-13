import type { NotificationEvent } from "@/server/notify/events"
import type { NotificationLocale } from "@/db/schema"

import { tg } from "./api"
import { sendPaymentCard, sendRegistrationCard } from "./cards"
import { keyboard, openAppButton } from "./keyboards"

export interface TelegramDelivery {
  chatId: string
  locale: NotificationLocale
  /** Plain-text rendering from the notifications slice (always present). */
  text: string
  event: NotificationEvent
  recipientRole: "admin" | "member"
}

/** In-app path a member notification should open. */
function memberPath(event: NotificationEvent): string {
  return "membershipId" in event ? `/me/circles/${event.membershipId}` : "/me"
}

/**
 * Delivers one notification to a linked Telegram chat. Stateless (runs in the
 * web server and the worker): managers get the receipt photo or the
 * registration with Approve/Reject buttons; everything else is a plain message
 * (members get an "Open in app" button when the app is served over https).
 * Throws on failure so the dispatcher can log it.
 */
export async function deliverTelegram(d: TelegramDelivery): Promise<void> {
  if (d.recipientRole === "admin") {
    if (d.event.type === "payment_submitted") {
      await sendPaymentCard({
        chatId: d.chatId,
        locale: d.locale,
        paymentId: d.event.paymentId,
        text: d.text,
      })
      return
    }
    if (d.event.type === "registration_submitted") {
      await sendRegistrationCard({
        chatId: d.chatId,
        locale: d.locale,
        membershipId: d.event.membershipId,
        text: d.text,
      })
      return
    }
  }
  const reply_markup =
    d.recipientRole === "member"
      ? keyboard([[openAppButton(d.locale, memberPath(d.event))]])
      : undefined
  await tg("sendMessage", { chat_id: d.chatId, text: d.text, reply_markup })
}

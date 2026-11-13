import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"

import { notificationLocale } from "@/db/schema"
import type { NotificationLocale } from "@/db/schema"
import { requireUser } from "@/server/guard"
import {
  createTelegramLinkToken,
  getNotificationSettings,
  unlinkTelegram,
  updateNotificationSettings,
} from "@/server/notify/settings"
import { getBotInfo, telegramEnabled } from "@/server/telegram/api"
import { whatsappEnabled } from "@/server/whatsapp/openwa"

/**
 * The signed-in user's own notification settings (members and the manager):
 * channel toggles, notification language and the Telegram link.
 */

export interface MyNotificationSettings {
  /** The server has a Telegram bot configured. */
  telegramAvailable: boolean
  /** The server has a WhatsApp (OpenWA) gateway configured. */
  whatsappAvailable: boolean
  telegram: {
    linked: boolean
    /** "@username" without the @, when the Telegram account has one. */
    username: string | null
    linkedAt: Date | null
  }
  telegramEnabled: boolean
  whatsappEnabled: boolean
  /** WhatsApp messages go to this number (the account's username). */
  phone: string | null
  locale: NotificationLocale
}

export const getMyNotificationSettings = createServerFn({
  method: "GET",
}).handler(async (): Promise<MyNotificationSettings> => {
  const session = await requireUser()
  const settings = await getNotificationSettings(session.user.id)
  return {
    telegramAvailable: telegramEnabled(),
    whatsappAvailable: whatsappEnabled(),
    telegram: {
      linked: settings.telegramChatId !== null,
      username: settings.telegramUsername,
      linkedAt: settings.telegramLinkedAt,
    },
    telegramEnabled: settings.telegramEnabled,
    whatsappEnabled: settings.whatsappEnabled,
    phone: session.user.username ?? null,
    locale: settings.locale,
  }
})

export const updateMyNotificationSettings = createServerFn({ method: "POST" })
  .validator(
    z
      .object({
        telegramEnabled: z.boolean().optional(),
        whatsappEnabled: z.boolean().optional(),
        locale: z.enum(notificationLocale).optional(),
      })
      .strict()
  )
  .handler(async ({ data }) => {
    const session = await requireUser()
    if (Object.keys(data).length === 0) return
    await updateNotificationSettings(session.user.id, data)
  })

/**
 * Deep link that opens the bot with a one-time link token (valid 15 min);
 * pressing Start links the Telegram account. Throws "telegram_disabled" when
 * no bot is configured, "telegram_unavailable" when the bot can't be reached.
 */
export const createMyTelegramLink = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ url: string }> => {
    const session = await requireUser()
    if (!telegramEnabled()) throw new Error("telegram_disabled")
    let username: string
    try {
      username = (await getBotInfo()).username
    } catch (error) {
      console.error("telegram getMe failed", error)
      throw new Error("telegram_unavailable")
    }
    const token = await createTelegramLinkToken(session.user.id)
    return { url: `https://t.me/${username}?start=${token}` }
  }
)

export const unlinkMyTelegram = createServerFn({ method: "POST" }).handler(
  async () => {
    const session = await requireUser()
    await unlinkTelegram(session.user.id)
  }
)

import { createServerFn } from "@tanstack/react-start"

import { requireUser } from "@/server/guard"
import { getNotificationSettings } from "@/server/notify/settings"
import { getBotInfo, tg, telegramEnabled } from "@/server/telegram/api"
import type { WhatsAppStatus } from "@/server/whatsapp/openwa"
import { getWhatsAppStatus, sendWhatsAppText } from "@/server/whatsapp/openwa"

/**
 * Manager-only health checks and test sends for the messaging integrations
 * (WhatsApp through OpenWA, the Telegram bot). Shown on /me/account for admins.
 */

export interface TelegramStatus {
  configured: boolean
  /** Bot username from getMe; null when not configured or unreachable. */
  botUsername: string | null
  error: string | null
}

export interface IntegrationStatus {
  whatsapp: WhatsAppStatus
  telegram: TelegramStatus
  checkedAt: Date
}

async function getTelegramStatus(): Promise<TelegramStatus> {
  if (!telegramEnabled()) {
    return { configured: false, botUsername: null, error: null }
  }
  try {
    const bot = await getBotInfo()
    return { configured: true, botUsername: bot.username, error: null }
  } catch (error) {
    console.error("telegram getMe failed", error)
    return { configured: true, botUsername: null, error: "bot unreachable" }
  }
}

export const getIntegrationStatus = createServerFn({ method: "GET" }).handler(
  async (): Promise<IntegrationStatus> => {
    await requireUser({ role: "admin" })
    const [whatsapp, telegram] = await Promise.all([
      getWhatsAppStatus(),
      getTelegramStatus(),
    ])
    return { whatsapp, telegram, checkedAt: new Date() }
  }
)

function testText(): string {
  const time = new Date().toLocaleString("en-GB", { timeZone: "Asia/Riyadh" })
  return `✅ جمعيتي: رسالة تجريبية — الإشعارات تعمل.\n✅ Jam3eati: test message — notifications work.\n${time}`
}

/**
 * Sends a test WhatsApp message to the manager's own number (their username).
 * Errors: whatsapp_disabled, invalid_phone, whatsapp_failed.
 */
export const sendTestWhatsApp = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ to: string }> => {
    const session = await requireUser({ role: "admin" })
    const phone = session.user.username
    if (!phone) throw new Error("invalid_phone")
    try {
      await sendWhatsAppText(phone, testText())
    } catch (error) {
      if (error instanceof Error && error.message === "whatsapp_disabled") {
        throw error
      }
      console.error("openwa test send failed", error)
      throw new Error("whatsapp_failed")
    }
    return { to: phone }
  }
)

/**
 * Sends a test Telegram message to the manager's linked chat.
 * Errors: telegram_disabled, telegram_not_linked, telegram_unavailable.
 */
export const sendTestTelegram = createServerFn({ method: "POST" }).handler(
  async () => {
    const session = await requireUser({ role: "admin" })
    if (!telegramEnabled()) throw new Error("telegram_disabled")
    const settings = await getNotificationSettings(session.user.id)
    if (!settings.telegramChatId) throw new Error("telegram_not_linked")
    try {
      await tg("sendMessage", {
        chat_id: settings.telegramChatId,
        text: testText(),
      })
    } catch (error) {
      console.error("telegram test send failed", error)
      throw new Error("telegram_unavailable")
    }
  }
)

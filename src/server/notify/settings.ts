/**
 * Per-user notification settings and Telegram account linking. Plain server
 * functions (no request context), shared by the web app, the notification
 * dispatcher and the Telegram bot worker.
 */
import { and, eq, gt, inArray, lt } from "drizzle-orm"

import { db } from "@/db"
import type { NotificationLocale } from "@/db/schema"
import { notificationSettings, telegramLinkToken, user } from "@/db/schema"
import { normalizeSaudiPhone } from "@/server/domain"

export interface NotificationSettings {
  userId: string
  telegramChatId: string | null
  telegramUsername: string | null
  telegramLinkedAt: Date | null
  telegramEnabled: boolean
  whatsappEnabled: boolean
  locale: NotificationLocale
}

function defaults(userId: string): NotificationSettings {
  return {
    userId,
    telegramChatId: null,
    telegramUsername: null,
    telegramLinkedAt: null,
    telegramEnabled: true,
    whatsappEnabled: true,
    locale: "ar",
  }
}

/** Settings for one user; defaults when no row exists yet. */
export async function getNotificationSettings(
  userId: string
): Promise<NotificationSettings> {
  const row = await db.query.notificationSettings.findFirst({
    where: eq(notificationSettings.userId, userId),
  })
  return row ?? defaults(userId)
}

/** Settings for many users (missing rows filled with defaults), keyed by user id. */
export async function getNotificationSettingsMany(
  userIds: string[]
): Promise<Map<string, NotificationSettings>> {
  const result = new Map(userIds.map((id) => [id, defaults(id)]))
  if (userIds.length === 0) return result
  const rows = await db.query.notificationSettings.findMany({
    where: inArray(notificationSettings.userId, userIds),
  })
  for (const row of rows) result.set(row.userId, row)
  return result
}

/** Upserts the user's preferences (channels and language). */
export async function updateNotificationSettings(
  userId: string,
  patch: Partial<
    Pick<NotificationSettings, "telegramEnabled" | "whatsappEnabled" | "locale">
  >
): Promise<void> {
  await db
    .insert(notificationSettings)
    .values({ userId, ...patch })
    .onConflictDoUpdate({ target: notificationSettings.userId, set: patch })
}

/**
 * Links a Telegram private chat to a user. A chat linked to another user is
 * moved over (one Telegram account ↔ one app account).
 */
export async function linkTelegram(input: {
  userId: string
  chatId: string
  username: string | null
}): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(notificationSettings)
      .set({
        telegramChatId: null,
        telegramUsername: null,
        telegramLinkedAt: null,
      })
      .where(eq(notificationSettings.telegramChatId, input.chatId))
    const linked = {
      telegramChatId: input.chatId,
      telegramUsername: input.username,
      telegramLinkedAt: new Date(),
    }
    await tx
      .insert(notificationSettings)
      .values({ userId: input.userId, ...linked })
      .onConflictDoUpdate({ target: notificationSettings.userId, set: linked })
  })
}

export async function unlinkTelegram(userId: string): Promise<void> {
  await db
    .update(notificationSettings)
    .set({
      telegramChatId: null,
      telegramUsername: null,
      telegramLinkedAt: null,
    })
    .where(eq(notificationSettings.userId, userId))
}

export interface LinkedUser {
  id: string
  name: string
  username: string | null
  /** "admin" = manager. */
  role: "admin" | "member"
  banned: boolean
  settings: NotificationSettings
}

/** The app user linked to a Telegram private chat (= Telegram user id), or null. */
export async function findUserByTelegramChat(
  chatId: string
): Promise<LinkedUser | null> {
  const row = await db.query.notificationSettings.findFirst({
    where: eq(notificationSettings.telegramChatId, chatId),
    with: { user: true },
  })
  if (!row) return null
  const { user: u, ...settings } = row
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    role: u.role === "admin" ? "admin" : "member",
    banned: u.banned === true,
    settings,
  }
}

/** The app user whose username is this phone number (any format), or null. */
export async function findUserByPhone(
  phone: string
): Promise<{ id: string; name: string } | null> {
  let canonical: string
  try {
    canonical = normalizeSaudiPhone(phone)
  } catch {
    return null
  }
  const local = canonical.slice(1)
  const row = await db.query.user.findFirst({
    columns: { id: true, name: true },
    where: inArray(user.username, [
      canonical,
      local,
      `966${local}`,
      `00966${local}`,
    ]),
  })
  return row ?? null
}

const LINK_TOKEN_TTL_MS = 15 * 60_000

/**
 * One-time token for t.me/<bot>?start=<token> (Telegram allows [A-Za-z0-9_-],
 * up to 64 chars). Valid 15 minutes.
 */
export async function createTelegramLinkToken(userId: string): Promise<string> {
  const token = Buffer.from(
    crypto.getRandomValues(new Uint8Array(24))
  ).toString("base64url")
  await db
    .delete(telegramLinkToken)
    .where(lt(telegramLinkToken.expiresAt, new Date()))
  await db.insert(telegramLinkToken).values({
    token,
    userId,
    expiresAt: new Date(Date.now() + LINK_TOKEN_TTL_MS),
  })
  return token
}

/** Consumes a link token; returns its user id, or null if unknown/expired. */
export async function consumeTelegramLinkToken(
  token: string
): Promise<string | null> {
  const rows = await db
    .delete(telegramLinkToken)
    .where(
      and(
        eq(telegramLinkToken.token, token),
        gt(telegramLinkToken.expiresAt, new Date())
      )
    )
    .returning({ userId: telegramLinkToken.userId })
  return rows.length > 0 ? rows[0].userId : null
}

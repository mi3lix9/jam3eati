import type { BetterAuthPlugin } from "better-auth"
import { APIError, createAuthEndpoint } from "better-auth/api"
import { setSessionCookie } from "better-auth/cookies"
import { z } from "zod"

import { findUserByTelegramChat } from "@/server/notify/settings"
import { telegramToken } from "@/server/telegram/api"
import {
  InvalidInitDataError,
  verifyTelegramInitData,
} from "@/server/telegram/init-data"

/**
 * Error codes returned in the body's `code` (the client maps them to the
 * `error.<code>` messages).
 */
export const TELEGRAM_AUTH_ERRORS = {
  telegram_disabled: {
    code: "telegram_disabled",
    message: "Telegram is not configured",
  },
  invalid_init_data: {
    code: "invalid_init_data",
    message: "Invalid or expired Telegram data",
  },
  telegram_not_linked: {
    code: "telegram_not_linked",
    message: "This Telegram account is not linked to an account",
  },
  banned: { code: "banned", message: "This account is disabled" },
} as const

/**
 * Sign-in from the Telegram Mini App (/tg). POST /api/auth/telegram/mini-app
 * with `{ initData }` (Telegram.WebApp.initData): verifies it with the bot
 * token, finds the app user linked to that Telegram account
 * (notification_settings.telegram_chat_id = Telegram user id) and starts a
 * normal session. Only already-linked accounts can sign in; nothing is created.
 */
export function telegramMiniApp() {
  return {
    id: "telegram-mini-app",
    endpoints: {
      signInTelegramMiniApp: createAuthEndpoint(
        "/telegram/mini-app",
        {
          method: "POST",
          body: z.object({ initData: z.string().min(1).max(8192) }),
        },
        async (ctx) => {
          const token = telegramToken()
          if (!token) {
            throw APIError.from(
              "NOT_FOUND",
              TELEGRAM_AUTH_ERRORS.telegram_disabled
            )
          }
          let telegramUserId: number
          try {
            telegramUserId = verifyTelegramInitData(ctx.body.initData, token)
              .user.id
          } catch (error) {
            if (error instanceof InvalidInitDataError) {
              ctx.context.logger.warn(`telegram mini app: ${error.reason}`)
              throw APIError.from(
                "UNAUTHORIZED",
                TELEGRAM_AUTH_ERRORS.invalid_init_data
              )
            }
            throw error
          }

          const linked = await findUserByTelegramChat(String(telegramUserId))
          if (!linked) {
            throw APIError.from(
              "FORBIDDEN",
              TELEGRAM_AUTH_ERRORS.telegram_not_linked
            )
          }
          if (linked.banned) {
            throw APIError.from("FORBIDDEN", TELEGRAM_AUTH_ERRORS.banned)
          }
          const user = await ctx.context.internalAdapter.findUserById(linked.id)
          if (!user) {
            throw APIError.from(
              "FORBIDDEN",
              TELEGRAM_AUTH_ERRORS.telegram_not_linked
            )
          }
          const session = await ctx.context.internalAdapter.createSession(
            user.id
          )
          await setSessionCookie(ctx, { session, user })
          return ctx.json({
            role: linked.role,
            home: linked.role === "admin" ? "/manager" : "/me",
          })
        }
      ),
    },
    rateLimit: [
      {
        pathMatcher: (path) => path === "/telegram/mini-app",
        window: 60,
        max: 20,
      },
    ],
  } satisfies BetterAuthPlugin
}

import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { admin, username } from "better-auth/plugins"
import { tanstackStartCookies } from "better-auth/tanstack-start"

import { db } from "@/db"
import * as schema from "@/db/schema"
import { telegramMiniApp } from "@/lib/telegram-auth"

/**
 * Roles: "admin" = manager (owner of the circles), "user" = member.
 * Public sign-up is disabled; the manager creates member accounts and
 * shares the initial password with them (see src/server/members.ts).
 * Members sign in with their phone number as username.
 */
export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "sqlite", schema }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 6,
  },
  // App port is bound to 127.0.0.1; only the Cloudflare Tunnel (or another
  // reverse proxy) can set these.
  advanced: {
    ipAddress: { ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"] },
  },
  plugins: [
    username({
      minUsernameLength: 3,
      maxUsernameLength: 32,
    }),
    admin({ defaultRole: "user", adminRoles: ["admin"] }),
    // Sign-in from the Telegram Mini App for accounts linked to Telegram.
    telegramMiniApp(),
    tanstackStartCookies(),
  ],
})

export type Session = typeof auth.$Infer.Session

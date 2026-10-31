import { createServerFn } from "@tanstack/react-start"
import { getRequestHeaders } from "@tanstack/react-start/server"
import { asc, eq } from "drizzle-orm"
import { z } from "zod"

import { db } from "@/db"
import { user } from "@/db/schema"
import { auth } from "@/lib/auth"
import { requireUser } from "@/server/guard"
import { memberEmail } from "@/server/identity"

export interface Person {
  id: string
  name: string
  username: string | null
  phone: string | null
  role: "admin" | "member"
  banned: boolean
}

/** Credentials shown once to the manager so they can be sent to the member. */
export interface IssuedCredentials {
  name: string
  username: string
  phone: string
  password: string
}

const PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"

function generatePassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return Array.from(
    bytes,
    (b) => PASSWORD_ALPHABET[b % PASSWORD_ALPHABET.length]
  ).join("")
}

/**
 * Phone/username as typed → login username: Arabic-Indic digits become ASCII,
 * separators (spaces, dashes, parentheses, "+") are dropped, letters lowercased.
 */
function normalizeUsername(input: string): string {
  return input
    .trim()
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s\-()+]/g, "")
    .toLowerCase()
}

export const listPeople = createServerFn({ method: "GET" }).handler(
  async (): Promise<Person[]> => {
    await requireUser({ role: "admin" })
    const rows = await db.query.user.findMany({ orderBy: [asc(user.name)] })
    return rows.map((u) => ({
      id: u.id,
      name: u.name,
      username: u.username,
      phone: u.displayUsername,
      role: u.role === "admin" ? "admin" : "member",
      banned: u.banned === true,
    }))
  }
)

export const createMember = createServerFn({ method: "POST" })
  .validator(
    z.object({
      name: z.string().trim().min(1),
      phone: z.string().trim().min(3),
    })
  )
  .handler(async ({ data }): Promise<IssuedCredentials> => {
    await requireUser({ role: "admin" })
    const username = normalizeUsername(data.phone)
    if (!/^[a-z0-9_.]{3,32}$/.test(username))
      throw new Error("invalid_username")
    const existing = await db.query.user.findFirst({
      where: eq(user.username, username),
    })
    if (existing) throw new Error("username_taken")
    const password = generatePassword()
    await auth.api.createUser({
      headers: getRequestHeaders(),
      body: {
        email: memberEmail(username),
        password,
        name: data.name,
        role: "user",
        data: { username, displayUsername: data.phone },
      },
    })
    return { name: data.name, username, phone: data.phone, password }
  })

export const resetMemberPassword = createServerFn({ method: "POST" })
  .validator(z.object({ userId: z.string().min(1) }))
  .handler(async ({ data }): Promise<IssuedCredentials> => {
    await requireUser({ role: "admin" })
    const target = await db.query.user.findFirst({
      where: eq(user.id, data.userId),
    })
    if (!target?.username) throw new Error("not_found")
    const password = generatePassword()
    await auth.api.setUserPassword({
      headers: getRequestHeaders(),
      body: { userId: target.id, newPassword: password },
    })
    return {
      name: target.name,
      username: target.username,
      phone: target.displayUsername ?? target.username,
      password,
    }
  })

export const setMemberBanned = createServerFn({ method: "POST" })
  .validator(z.object({ userId: z.string().min(1), banned: z.boolean() }))
  .handler(async ({ data }) => {
    const session = await requireUser({ role: "admin" })
    if (session.user.id === data.userId) throw new Error("cannot_ban_self")
    const headers = getRequestHeaders()
    if (data.banned) {
      await auth.api.banUser({ headers, body: { userId: data.userId } })
    } else {
      await auth.api.unbanUser({ headers, body: { userId: data.userId } })
    }
  })

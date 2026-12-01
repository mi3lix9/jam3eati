import { createServerFn } from "@tanstack/react-start"
import { getRequestHeaders } from "@tanstack/react-start/server"
import { and, eq, inArray } from "drizzle-orm"
import { hashPassword } from "better-auth/crypto"
import { z } from "zod"

import { db } from "@/db"
import type { MembershipStatus } from "@/db/schema"
import { account, circle, membership, share, user } from "@/db/schema"
import { auth } from "@/lib/auth"
import {
  circleCalculator,
  normalizeSaudiPhone,
  slotAvailability,
} from "@/server/domain"
import type { CircleCalculation, MonthAvailability } from "@/server/domain"
import { requireUser } from "@/server/guard"
import { notify } from "@/server/notify"
import { memberEmail } from "@/server/identity"
import { clientIp, rateLimit } from "@/server/rate-limit"
import { reserveSlots } from "@/server/registration"

export interface RegistrationInfo {
  name: string
  baseAmount: number
  durationMonths: number
  slotsPerMonth: number
  startMonth: string
  /** Manager switch; registration also needs the circle to still be a draft. */
  registrationOpen: boolean
  /** registrationOpen && circle not yet activated && at least one free slot. */
  canRegister: boolean
  /** null = unlimited. */
  maxSlotsPerPerson: number | null
  calculator: CircleCalculation
  /** One entry per circle month (month = 1-based payout month). */
  months: MonthAvailability[]
  /** The signed-in visitor's registration here, if any. */
  viewer: { membershipId: string; status: MembershipStatus } | null
}

export interface RegistrationResult {
  membershipId: string
  /** false if the account was created but the automatic sign-in failed: send them to /login. */
  signedIn: boolean
}

const inviteCode = z.string().trim().min(4).max(32)
const months = z.array(z.number().int().min(1).max(120)).min(1).max(50)

async function loadByInvite(code: string) {
  const row = await db.query.circle.findFirst({
    where: eq(circle.inviteCode, code),
  })
  if (!row) throw new Error("not_found")
  return row
}

/** Public: circle details and free slots for a registration link. */
export const getRegistrationInfo = createServerFn({ method: "GET" })
  .validator(z.object({ inviteCode }))
  .handler(async ({ data }): Promise<RegistrationInfo> => {
    const c = await loadByInvite(data.inviteCode)
    const held = await db
      .select({ payoutMonth: share.payoutMonth })
      .from(share)
      .where(eq(share.circleId, c.id))
    const monthsAvailability = slotAvailability({
      startMonth: c.startMonth,
      durationMonths: c.durationMonths,
      slotsPerMonth: c.slotsPerMonth,
      heldMonths: held.map((s) => s.payoutMonth),
    })
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    const mine = session
      ? await db.query.membership.findFirst({
          columns: { id: true, status: true },
          where: and(
            eq(membership.circleId, c.id),
            eq(membership.userId, session.user.id)
          ),
        })
      : undefined
    const open = c.registrationOpen && c.status === "draft"
    return {
      name: c.name,
      baseAmount: c.baseAmount,
      durationMonths: c.durationMonths,
      slotsPerMonth: c.slotsPerMonth,
      startMonth: c.startMonth,
      registrationOpen: c.registrationOpen,
      canRegister: open && monthsAvailability.some((m) => m.free > 0),
      maxSlotsPerPerson: c.maxSlotsPerPerson,
      calculator: circleCalculator(c),
      months: monthsAvailability,
      viewer: mine ? { membershipId: mine.id, status: mine.status } : null,
    }
  })

/** Existing usernames that denote the same number as canonical "05XXXXXXXX". */
function phoneVariants(canonical: string): string[] {
  const local = canonical.slice(1)
  return [canonical, local, `966${local}`, `00966${local}`]
}

function isUniqueViolation(error: unknown): boolean {
  for (let e: unknown = error; e instanceof Error; e = e.cause) {
    if (/UNIQUE constraint/i.test(e.message)) return true
  }
  return false
}

/**
 * Public. Creates the account (role user), a pending membership and one share
 * per entry of `months` (repeat a month for several slots) in one write
 * transaction, then signs the visitor in (session cookie).
 * Errors: not_found, registration_closed, invalid_phone, phone_taken,
 * slot_full, month_out_of_range, too_many_slots, rate_limited, invalid_input.
 */
export const registerForCircle = createServerFn({ method: "POST" })
  .validator(
    z.object({
      inviteCode,
      name: z.string().trim().min(2).max(80),
      phone: z.string().trim().min(5).max(32),
      password: z.string().min(6).max(128),
      months,
    })
  )
  .handler(async ({ data }): Promise<RegistrationResult> => {
    rateLimit(`register:${clientIp()}`, 10, 10 * 60_000)
    const c = await loadByInvite(data.inviteCode)
    const phone = normalizeSaudiPhone(data.phone)
    const existing = await db.query.user.findFirst({
      columns: { id: true, username: true },
      where: inArray(user.username, phoneVariants(phone)),
    })
    // A user without a password (imported from an old circle) is claimed by
    // whoever registers with that phone; one with a password is taken.
    if (existing) {
      const credential = await db.query.account.findFirst({
        columns: { id: true },
        where: and(
          eq(account.userId, existing.id),
          eq(account.providerId, "credential")
        ),
      })
      if (credential) throw new Error("phone_taken")
    }

    const passwordHash = await hashPassword(data.password)
    const userId = existing?.id ?? crypto.randomUUID()
    const username = existing?.username ?? phone
    const now = new Date()
    let membershipId: string
    try {
      membershipId = await db.transaction(async (tx) => {
        if (existing) {
          await tx
            .update(user)
            .set({ name: data.name, updatedAt: now })
            .where(eq(user.id, userId))
        } else {
          await tx.insert(user).values({
            id: userId,
            name: data.name,
            email: memberEmail(phone),
            emailVerified: false,
            username: phone,
            displayUsername: phone,
            role: "user",
            createdAt: now,
            updatedAt: now,
          })
        }
        await tx.insert(account).values({
          id: crypto.randomUUID(),
          accountId: userId,
          providerId: "credential",
          userId,
          password: passwordHash,
          createdAt: now,
          updatedAt: now,
        })
        return reserveSlots(tx, { circleId: c.id, userId, months: data.months })
      })
    } catch (error) {
      if (isUniqueViolation(error)) throw new Error("phone_taken")
      throw error
    }

    notify({ type: "registration_submitted", membershipId })

    let signedIn = true
    try {
      await auth.api.signInUsername({
        headers: getRequestHeaders(),
        body: { username, password: data.password },
      })
    } catch (error) {
      console.error("sign-in after registration failed", error)
      signedIn = false
    }
    return { membershipId, signedIn }
  })

/**
 * Signed-in member joins a circle (pending approval).
 * Errors: unauthorized, not_found, registration_closed, already_registered,
 * slot_full, month_out_of_range, too_many_slots, rate_limited.
 */
export const registerAsCurrentUser = createServerFn({ method: "POST" })
  .validator(z.object({ inviteCode, months }))
  .handler(async ({ data }): Promise<RegistrationResult> => {
    const session = await requireUser()
    rateLimit(`register-user:${session.user.id}`, 20, 10 * 60_000)
    const c = await loadByInvite(data.inviteCode)
    const membershipId = await db.transaction((tx) =>
      reserveSlots(tx, {
        circleId: c.id,
        userId: session.user.id,
        months: data.months,
      })
    )
    notify({ type: "registration_submitted", membershipId })
    return { membershipId, signedIn: true }
  })

import { and, eq } from "drizzle-orm"

import type { db } from "@/db"
import { circle, membership, share } from "@/db/schema"
import {
  assertCanReserve,
  assertWithinSlotLimit,
  DomainError,
} from "@/server/domain"

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/**
 * Inside a write transaction: re-checks that registration is open and that the
 * requested months still have free slots (pending + approved shares count),
 * then inserts a pending membership with one share per entry of `months`.
 * A rejected member re-applies: their membership turns pending again.
 * Re-checking in the same transaction is what stops concurrent registrations
 * from overbooking. Throws Error/DomainError codes; the caller's transaction
 * rolls back.
 */
export async function reserveSlots(
  tx: Tx,
  input: { circleId: string; userId: string; months: number[] }
): Promise<string> {
  const c = await tx.query.circle.findFirst({
    where: eq(circle.id, input.circleId),
  })
  if (!c) throw new Error("not_found")
  if (c.status !== "draft" || !c.registrationOpen) {
    throw new Error("registration_closed")
  }
  const existing = await tx.query.membership.findFirst({
    columns: { id: true, status: true },
    where: and(
      eq(membership.circleId, c.id),
      eq(membership.userId, input.userId)
    ),
  })
  if (existing && existing.status !== "rejected") {
    throw new Error("already_registered")
  }
  if (input.months.length === 0)
    throw new DomainError("no_shares", "No slots requested")
  assertWithinSlotLimit(input.months.length, 0, c.maxSlotsPerPerson)
  const held = await tx
    .select({ payoutMonth: share.payoutMonth })
    .from(share)
    .where(eq(share.circleId, c.id))
  assertCanReserve(
    input.months,
    held.map((s) => s.payoutMonth),
    c.durationMonths,
    c.slotsPerMonth
  )
  const [m] = existing
    ? await tx
        .update(membership)
        .set({
          status: "pending",
          reviewedAt: null,
          reviewedBy: null,
          reviewNote: null,
        })
        .where(eq(membership.id, existing.id))
        .returning({ id: membership.id })
    : await tx
        .insert(membership)
        .values({ circleId: c.id, userId: input.userId, status: "pending" })
        .returning({ id: membership.id })
  await tx.insert(share).values(
    input.months.map((payoutMonth) => ({
      circleId: c.id,
      membershipId: m.id,
      payoutMonth,
    }))
  )
  return m.id
}

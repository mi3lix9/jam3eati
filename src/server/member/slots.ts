import { createServerFn } from "@tanstack/react-start"
import { and, eq, inArray, ne } from "drizzle-orm"
import { z } from "zod"

import { db } from "@/db"
import type { MembershipStatus } from "@/db/schema"
import { membership, share } from "@/db/schema"
import {
  DomainError,
  assertCanReserve,
  assertWithinSlotLimit,
  planSlotChanges,
  slotAvailability,
} from "@/server/domain"
import type { MonthAvailability } from "@/server/domain"
import { requireUser } from "@/server/guard"
import type { Tx } from "@/server/registration"

/**
 * A member changing their own slots while the circle is a draft and its
 * registration is open: add, remove, move to another month, or withdraw.
 * Closing registration locks them. Any change sends an approved registration
 * back to pending for the manager to approve again; a rejected member picking
 * new slots sends a new request (the same membership, pending again).
 */

export interface MySlots {
  membershipId: string
  membershipStatus: MembershipStatus
  circleName: string
  baseAmount: number
  durationMonths: number
  slotsPerMonth: number
  /** null = unlimited. */
  maxSlotsPerPerson: number | null
  /** Availability counting only other members' slots as taken. */
  months: MonthAvailability[]
  /** The member's payout months, one entry per slot. */
  mine: number[]
  /** Slots the manager added without a month; edits leave them as they are. */
  unassigned: number
  /** Draft circle with registration open (rejected members may re-apply). */
  editable: boolean
}

const membershipId = z.string().min(1)

async function findOwn(tx: Tx | typeof db, id: string, userId: string) {
  const row = await tx.query.membership.findFirst({
    where: and(eq(membership.id, id), eq(membership.userId, userId)),
    with: { circle: true, shares: true, payments: { columns: { id: true } } },
  })
  if (!row) throw new Error("forbidden")
  return row
}

type OwnMembership = Awaited<ReturnType<typeof findOwn>>

function isEditable(row: OwnMembership): boolean {
  return (
    row.circle.status === "draft" &&
    row.circle.registrationOpen &&
    row.payments.length === 0
  )
}

function assertEditable(row: OwnMembership): void {
  if (row.circle.status !== "draft") throw new Error("circle_not_draft")
  if (!row.circle.registrationOpen) throw new Error("registration_closed")
  if (row.payments.length > 0) throw new Error("membership_has_payments")
}

export const getMySlots = createServerFn({ method: "GET" })
  .validator(z.object({ membershipId }))
  .handler(async ({ data }): Promise<MySlots> => {
    const session = await requireUser()
    const row = await findOwn(db, data.membershipId, session.user.id)
    const c = row.circle
    const others = await db
      .select({ payoutMonth: share.payoutMonth })
      .from(share)
      .where(and(eq(share.circleId, c.id), ne(share.membershipId, row.id)))
    return {
      membershipId: row.id,
      membershipStatus: row.status,
      circleName: c.name,
      baseAmount: c.baseAmount,
      durationMonths: c.durationMonths,
      slotsPerMonth: c.slotsPerMonth,
      maxSlotsPerPerson: c.maxSlotsPerPerson,
      months: slotAvailability({
        startMonth: c.startMonth,
        durationMonths: c.durationMonths,
        slotsPerMonth: c.slotsPerMonth,
        heldMonths: others.map((s) => s.payoutMonth),
      }),
      mine: row.shares
        .flatMap((s) => (s.payoutMonth === null ? [] : [s.payoutMonth]))
        .sort((a, b) => a - b),
      unassigned: row.shares.filter((s) => s.payoutMonth === null).length,
      editable: isEditable(row),
    }
  })

/**
 * Replaces the member's dated slots with `months` (one entry per slot, repeat
 * a month for several). Unchanged slots are kept; slots without a month are
 * untouched. Re-checks free slots and the per-person limit in the same
 * transaction, like registration. An approved registration goes back to
 * pending if anything changed. Errors: forbidden, circle_not_draft,
 * registration_closed, membership_has_payments, no_shares, slot_full,
 * month_out_of_range, too_many_slots.
 */
export const updateMySlots = createServerFn({ method: "POST" })
  .validator(
    z.object({
      membershipId,
      months: z.array(z.number().int().min(1).max(120)).max(50),
    })
  )
  .handler(async ({ data }) => {
    const session = await requireUser()
    await db.transaction(async (tx) => {
      const row = await findOwn(tx, data.membershipId, session.user.id)
      assertEditable(row)
      const c = row.circle
      const unassigned = row.shares.filter((s) => s.payoutMonth === null).length
      if (data.months.length + unassigned === 0) {
        throw new DomainError("no_shares", "Withdraw instead of removing all")
      }
      assertWithinSlotLimit(data.months.length, unassigned, c.maxSlotsPerPerson)
      if (data.months.length > 0) {
        const others = await tx
          .select({ payoutMonth: share.payoutMonth })
          .from(share)
          .where(and(eq(share.circleId, c.id), ne(share.membershipId, row.id)))
        assertCanReserve(
          data.months,
          others.map((s) => s.payoutMonth),
          c.durationMonths,
          c.slotsPerMonth
        )
      }

      const { drop, add } = planSlotChanges(
        row.shares.flatMap((s) =>
          s.payoutMonth === null
            ? []
            : [{ id: s.id, payoutMonth: s.payoutMonth }]
        ),
        data.months
      )
      if (drop.length > 0) {
        await tx.delete(share).where(inArray(share.id, drop))
      }
      if (row.status !== "pending" && (drop.length > 0 || add.length > 0)) {
        await tx
          .update(membership)
          .set({
            status: "pending",
            reviewedAt: null,
            reviewedBy: null,
            reviewNote: null,
          })
          .where(eq(membership.id, row.id))
      }
      if (add.length > 0) {
        await tx.insert(share).values(
          add.map((payoutMonth) => ({
            circleId: c.id,
            membershipId: row.id,
            payoutMonth,
          }))
        )
      }
    })
  })

/** Deletes the member's registration and frees its slots, while editable. */
export const withdrawMyRegistration = createServerFn({ method: "POST" })
  .validator(z.object({ membershipId }))
  .handler(async ({ data }) => {
    const session = await requireUser()
    const row = await findOwn(db, data.membershipId, session.user.id)
    assertEditable(row)
    // Deleting a rejected registration would erase the manager's decision.
    if (row.status === "rejected") throw new Error("forbidden")
    await db.delete(membership).where(eq(membership.id, row.id))
  })

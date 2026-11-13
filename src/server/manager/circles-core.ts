/**
 * Server-only: never import this from a route or component. Files that define
 * server functions (createServerFn) are also bundled for the browser, where
 * only imports used inside handlers get stripped; anything they export keeps
 * its imports — and @/db (node:fs/path) would crash the client. So shared
 * logic for the web app, the Telegram bot and the worker lives here.
 */
import { eq } from "drizzle-orm"

import { db } from "@/db"
import type { MembershipStatus } from "@/db/schema"
import { membership, share } from "@/db/schema"
import { DomainError } from "@/server/domain"
import { notify } from "@/server/notify"

/** Throws not_found / circle_not_draft. */
export async function loadDraftMembership(membershipId: string) {
  const row = await db.query.membership.findFirst({
    where: eq(membership.id, membershipId),
    with: { circle: true, shares: true, payments: { columns: { id: true } } },
  })
  if (!row) throw new Error("not_found")
  if (row.circle.status !== "draft") throw new Error("circle_not_draft")
  return row
}

/**
 * Manager action, also used by the Telegram bot: pending → approved. Draft
 * circles only. The caller checks `actorId` is an admin.
 * Errors: not_found, circle_not_draft, not_reviewable, no_shares.
 */
export async function approveMembershipAs(
  actorId: string,
  membershipId: string
): Promise<void> {
  const m = await loadDraftMembership(membershipId)
  if (m.status !== "pending") throw new Error("not_reviewable")
  if (m.shares.length === 0)
    throw new DomainError("no_shares", "Membership has no slots")
  await db
    .update(membership)
    .set({ status: "approved", reviewedAt: new Date(), reviewedBy: actorId })
    .where(eq(membership.id, m.id))
  notify({ type: "registration_approved", membershipId: m.id })
}

/**
 * Manager action, also used by the Telegram bot: pending or approved →
 * rejected; deletes the membership's shares so its slots free up. Draft
 * circles only, and not once the member has payments.
 * Errors: not_found, circle_not_draft, not_reviewable, membership_has_payments.
 */
export async function rejectMembershipAs(
  actorId: string,
  membershipId: string,
  note: string | null
): Promise<void> {
  const m = await loadDraftMembership(membershipId)
  if (m.status === "rejected") throw new Error("not_reviewable")
  if (m.payments.length > 0) throw new Error("membership_has_payments")
  await db.transaction(async (tx) => {
    await tx.delete(share).where(eq(share.membershipId, m.id))
    await tx
      .update(membership)
      .set({
        status: "rejected",
        reviewedAt: new Date(),
        reviewedBy: actorId,
        reviewNote: note || null,
      })
      .where(eq(membership.id, m.id))
  })
  notify({
    type: "registration_rejected",
    membershipId: m.id,
    note: note || null,
  })
}

/** Pending → approved. Draft circles only. Errors: not_found, circle_not_draft, not_reviewable, no_shares. */

export interface PendingRegistration {
  membershipId: string
  circleId: string
  circleName: string
  memberName: string
  phone: string | null
  status: MembershipStatus
  slotCount: number
  /** slotCount * baseAmount */
  monthlyDue: number
}

const registrationWith = {
  user: { columns: { name: true, username: true, displayUsername: true } },
  circle: { columns: { id: true, name: true, baseAmount: true } },
  shares: { columns: { id: true } },
} as const

function toPendingRegistration(m: {
  id: string
  status: MembershipStatus
  user: {
    name: string
    username: string | null
    displayUsername: string | null
  }
  circle: { id: string; name: string; baseAmount: number }
  shares: Array<{ id: string }>
}): PendingRegistration {
  return {
    membershipId: m.id,
    circleId: m.circle.id,
    circleName: m.circle.name,
    memberName: m.user.name,
    phone: m.user.displayUsername ?? m.user.username,
    status: m.status,
    slotCount: m.shares.length,
    monthlyDue: m.shares.length * m.circle.baseAmount,
  }
}

/** One registration for review; null if it does not exist. */
export async function loadRegistrationReview(
  membershipId: string
): Promise<PendingRegistration | null> {
  const row = await db.query.membership.findFirst({
    where: eq(membership.id, membershipId),
    with: registrationWith,
  })
  return row ? toPendingRegistration(row) : null
}

/** Every pending registration across circles, oldest first. */
export async function loadPendingRegistrations(): Promise<
  PendingRegistration[]
> {
  const rows = await db.query.membership.findMany({
    where: eq(membership.status, "pending"),
    orderBy: [membership.createdAt],
    with: registrationWith,
  })
  return rows.map(toPendingRegistration)
}

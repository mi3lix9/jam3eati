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
import { membership, payout, share } from "@/db/schema"
import {
  DomainError,
  assertCanSwap,
  collectionAt,
  plannedDeductions,
} from "@/server/domain"
import { notify } from "@/server/notify"
import { saveUpload } from "@/server/uploads"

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

/**
 * Manager action: records one transfer to a member, covering all their unsent
 * shares of `month`, with their unpaid contribution for that month kept back.
 * `expectedAmount` is what the manager saw and transferred; if it changed
 * meanwhile (a payment was just approved), nothing is recorded. A payment
 * still under review must be decided first, since it changes the amount.
 * Errors: not_found, circle_not_active, share_paid_out, payment_needs_review,
 * payout_amount_changed, invalid_file.
 */
export async function sendPayout(input: {
  membershipId: string
  month: number
  expectedAmount: number
  proof: File | null
}): Promise<void> {
  const compute = async (reader: Pick<typeof db, "query">) => {
    const m = await reader.query.membership.findFirst({
      where: eq(membership.id, input.membershipId),
      with: {
        circle: true,
        shares: { with: { payout: true } },
        allocations: { columns: { month: true, amount: true } },
        payments: { columns: { status: true } },
      },
    })
    const shares = m?.shares.filter((s) => s.payoutMonth === input.month) ?? []
    if (!m || shares.length === 0) throw new Error("not_found")
    if (m.circle.status !== "active") throw new Error("circle_not_active")
    const unsent = shares.filter((s) => !s.payout)
    if (unsent.length === 0) throw new Error("share_paid_out")
    const { baseAmount, durationMonths } = m.circle
    const planned = plannedDeductions({
      baseAmount,
      durationMonths,
      allocations: m.allocations,
      shares: m.shares,
    })
    const rows = unsent.map((s) => {
      const deducted = planned.find((d) => d.shareId === s.id)?.amount ?? 0
      return {
        shareId: s.id,
        amount: baseAmount * durationMonths - deducted,
        deducted,
      }
    })
    if (
      rows.some((r) => r.deducted > 0) &&
      m.payments.some((p) => p.status === "pending")
    )
      throw new Error("payment_needs_review")
    if (rows.reduce((sum, r) => sum + r.amount, 0) !== input.expectedAmount)
      throw new Error("payout_amount_changed")
    return rows
  }
  // Checked before storing the upload, and again with the write.
  await compute(db)
  const proofPath = input.proof
    ? await saveUpload(input.proof, "payouts")
    : null
  const sentAt = new Date()
  const rows = await db.transaction(async (tx) => {
    const current = await compute(tx)
    await tx
      .insert(payout)
      .values(current.map((r) => ({ ...r, sentAt, proofPath })))
    return current
  })
  for (const r of rows) notify({ type: "payout_sent", shareId: r.shareId })
}

/**
 * Manager action: two shares of one circle trade payout months, the way to
 * change turns once every month is full.
 * Errors: not_found, circle_completed, share_paid_out, month_passed,
 * unassigned_shares, invalid_input.
 */
export async function swapShareMonths(input: {
  shareId: string
  withShareId: string
  now: Date
}): Promise<void> {
  await db.transaction(async (tx) => {
    const load = (id: string) =>
      tx.query.share.findFirst({
        where: eq(share.id, id),
        with: { circle: true, payout: { columns: { id: true } } },
      })
    const a = await load(input.shareId)
    const b = await load(input.withShareId)
    if (!a || !b || a.circleId !== b.circleId) throw new Error("not_found")
    if (a.circle.status === "completed") throw new Error("circle_completed")
    assertCanSwap(
      [
        { payoutMonth: a.payoutMonth, paidOut: Boolean(a.payout) },
        { payoutMonth: b.payoutMonth, paidOut: Boolean(b.payout) },
      ],
      a.circle.status === "active"
        ? collectionAt(a.circle.startMonth, input.now).month
        : null
    )
    await tx
      .update(share)
      .set({ payoutMonth: b.payoutMonth })
      .where(eq(share.id, a.id))
    await tx
      .update(share)
      .set({ payoutMonth: a.payoutMonth })
      .where(eq(share.id, b.id))
  })
}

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

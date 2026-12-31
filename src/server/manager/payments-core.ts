/**
 * Server-only: never import this from a route or component. Files that define
 * server functions (createServerFn) are also bundled for the browser, where
 * only imports used inside handlers get stripped; anything they export keeps
 * its imports — and @/db (node:fs/path) would crash the client. So shared
 * logic for the web app, the Telegram bot and the worker lives here.
 */
import { asc, desc, eq, inArray } from "drizzle-orm"

import { db } from "@/db"
import type { PaymentStatus } from "@/db/schema"
import { allocation, membership, payment } from "@/db/schema"
import { allocatePayment, recordedDeductions } from "@/server/domain"
import { notify } from "@/server/notify"

export interface ReviewPayment {
  id: string
  membershipId: string
  circleId: string
  circleName: string
  /** "YYYY-MM" of circle month 1, to label allocated months. */
  circleStartMonth: string
  memberName: string
  memberPhone: string | null
  amount: number
  monthlyDue: number
  receiptPath: string
  note: string | null
  status: PaymentStatus
  submittedAt: Date
  reviewedAt: Date | null
  reviewNote: string | null
  /** Circle months the approved amount was allocated to. */
  months: number[]
}

const paymentWith = {
  membership: {
    with: {
      user: { columns: { name: true, username: true, displayUsername: true } },
      circle: {
        columns: { id: true, name: true, baseAmount: true, startMonth: true },
      },
      shares: { columns: { id: true } },
    },
  },
  allocations: { columns: { month: true } },
} as const

interface PaymentRow {
  id: string
  amount: number
  receiptPath: string
  note: string | null
  status: PaymentStatus
  submittedAt: Date
  reviewedAt: Date | null
  reviewNote: string | null
  allocations: Array<{ month: number }>
  membership: {
    id: string
    user: {
      name: string
      username: string | null
      displayUsername: string | null
    }
    circle: { id: string; name: string; baseAmount: number; startMonth: string }
    shares: Array<{ id: string }>
  }
}

function toReview(p: PaymentRow): ReviewPayment {
  const m = p.membership
  return {
    id: p.id,
    membershipId: m.id,
    circleId: m.circle.id,
    circleName: m.circle.name,
    circleStartMonth: m.circle.startMonth,
    memberName: m.user.name,
    memberPhone: m.user.displayUsername ?? m.user.username,
    amount: p.amount,
    monthlyDue: m.shares.length * m.circle.baseAmount,
    receiptPath: p.receiptPath,
    note: p.note,
    status: p.status,
    submittedAt: p.submittedAt,
    reviewedAt: p.reviewedAt,
    reviewNote: p.reviewNote,
    months: p.allocations.map((a) => a.month).sort((a, b) => a - b),
  }
}

/** Every payment waiting for review, oldest first. */
export async function loadPendingPayments(): Promise<ReviewPayment[]> {
  const rows = await db.query.payment.findMany({
    where: eq(payment.status, "pending"),
    orderBy: [asc(payment.submittedAt)],
    with: paymentWith,
  })
  return rows.map(toReview)
}

/** Every payment of one circle, reviewed ones included, newest first. */
export async function loadCirclePayments(
  circleId: string
): Promise<ReviewPayment[]> {
  const rows = await db.query.payment.findMany({
    where: inArray(
      payment.membershipId,
      db
        .select({ id: membership.id })
        .from(membership)
        .where(eq(membership.circleId, circleId))
    ),
    orderBy: [desc(payment.submittedAt)],
    with: paymentWith,
  })
  return rows.map(toReview)
}

/** One payment as the manager reviews it; null if it does not exist. */
export async function loadReviewPayment(
  paymentId: string
): Promise<ReviewPayment | null> {
  const row = await db.query.payment.findFirst({
    where: eq(payment.id, paymentId),
    with: paymentWith,
  })
  return row ? toReview(row) : null
}

/**
 * Manager action, also used by the Telegram bot: allocates the amount to whole
 * months, earliest unpaid first, atomically. The caller checks `actorId` is an
 * admin. Errors: not_found, not_pending, DomainError codes.
 */
export async function approvePaymentAs(
  actorId: string,
  paymentId: string
): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await tx.query.payment.findFirst({
      where: eq(payment.id, paymentId),
      with: {
        membership: {
          with: {
            circle: true,
            shares: { with: { payout: true } },
            allocations: { columns: { month: true, amount: true } },
          },
        },
      },
    })
    if (!row) throw new Error("not_found")
    if (row.status !== "pending") throw new Error("not_pending")
    const m = row.membership
    const parts = allocatePayment({
      amount: row.amount,
      monthlyDue: m.shares.length * m.circle.baseAmount,
      durationMonths: m.circle.durationMonths,
      existing: [...m.allocations, ...recordedDeductions(m.shares)],
    })
    await tx
      .insert(allocation)
      .values(
        parts.map((p) => ({ paymentId: row.id, membershipId: m.id, ...p }))
      )
    await tx
      .update(payment)
      .set({ status: "approved", reviewedAt: new Date(), reviewedBy: actorId })
      .where(eq(payment.id, row.id))
  })
  notify({ type: "payment_approved", paymentId })
}

/** Manager action, also used by the Telegram bot. Errors: not_found, not_pending. */
export async function rejectPaymentAs(
  actorId: string,
  paymentId: string,
  note: string
): Promise<void> {
  const row = await db.query.payment.findFirst({
    where: eq(payment.id, paymentId),
  })
  if (!row) throw new Error("not_found")
  if (row.status !== "pending") throw new Error("not_pending")
  await db
    .update(payment)
    .set({
      status: "rejected",
      reviewedAt: new Date(),
      reviewedBy: actorId,
      reviewNote: note,
    })
    .where(eq(payment.id, row.id))
  notify({ type: "payment_rejected", paymentId, note })
}

/** Allocates the amount to whole months, earliest unpaid first, atomically. */

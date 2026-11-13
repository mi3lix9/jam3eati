import { createServerFn } from "@tanstack/react-start"
import { desc, eq, ne } from "drizzle-orm"
import { z } from "zod"

import { db } from "@/db"
import type { PaymentStatus } from "@/db/schema"
import { allocation, payment } from "@/db/schema"
import { allocatePayment } from "@/server/domain"
import { requireUser } from "@/server/guard"
import { notify } from "@/server/notify"

export interface ReviewPayment {
  id: string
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

export interface PaymentQueue {
  pending: ReviewPayment[]
  reviewed: ReviewPayment[]
}

const HISTORY_LIMIT = 200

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

export const listPayments = createServerFn({ method: "GET" }).handler(
  async (): Promise<PaymentQueue> => {
    await requireUser({ role: "admin" })
    return loadPaymentQueue()
  }
)

export const countPendingPayments = createServerFn({ method: "GET" }).handler(
  async (): Promise<number> => {
    await requireUser({ role: "admin" })
    const rows = await db
      .select({ id: payment.id })
      .from(payment)
      .where(eq(payment.status, "pending"))
    return rows.length
  }
)

export async function loadPaymentQueue(): Promise<PaymentQueue> {
  const [pending, reviewed] = await Promise.all([
    db.query.payment.findMany({
      where: eq(payment.status, "pending"),
      orderBy: [payment.submittedAt],
      with: paymentWith,
    }),
    db.query.payment.findMany({
      where: ne(payment.status, "pending"),
      orderBy: [desc(payment.reviewedAt)],
      limit: HISTORY_LIMIT,
      with: paymentWith,
    }),
  ])
  return { pending: pending.map(toReview), reviewed: reviewed.map(toReview) }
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
            shares: { columns: { id: true } },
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
      existing: m.allocations,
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
export const approvePayment = createServerFn({ method: "POST" })
  .validator(z.object({ paymentId: z.string().min(1) }))
  .handler(async ({ data }) => {
    const session = await requireUser({ role: "admin" })
    await approvePaymentAs(session.user.id, data.paymentId)
  })

export const rejectPayment = createServerFn({ method: "POST" })
  .validator(
    z.object({ paymentId: z.string().min(1), note: z.string().trim().min(1) })
  )
  .handler(async ({ data }) => {
    const session = await requireUser({ role: "admin" })
    await rejectPaymentAs(session.user.id, data.paymentId, data.note)
  })

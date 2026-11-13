import { createServerFn } from "@tanstack/react-start"
import { and, eq } from "drizzle-orm"
import { z } from "zod"

import type {
  CircleStatus,
  MembershipStatus,
  PaymentStatus,
  allocation,
  circle,
  payout,
  share,
} from "@/db/schema"
import { db } from "@/db"
import { membership, payment } from "@/db/schema"
import {
  allocatePayment,
  calendarMonth,
  collectionAt,
  monthStates,
  paidByMonth,
} from "@/server/domain"
import type { MonthState } from "@/server/domain"
import { requireUser } from "@/server/guard"
import { notify } from "@/server/notify"
import { saveUpload } from "@/server/uploads"

export interface MemberMonth {
  month: number
  /** "YYYY-MM" */
  calendarMonth: string
  state: MonthState
  /** Approved amount allocated to this month. */
  paid: number
}

export interface MemberPayout {
  shareId: string
  /** null until the manager assigns it. */
  month: number | null
  calendarMonth: string | null
  amount: number
  sentAt: Date | null
  proofPath: string | null
}

export interface MemberPayment {
  id: string
  amount: number
  status: PaymentStatus
  submittedAt: Date
  receiptPath: string
  note: string | null
  reviewNote: string | null
  /** Circle months an approved payment was applied to. */
  months: number[]
}

export interface MemberCircle {
  membershipId: string
  /** pending = awaiting the manager's approval; rejected = declined (no slots, no payments). */
  membershipStatus: MembershipStatus
  reviewNote: string | null
  circleName: string
  circleStatus: CircleStatus
  /** Manager switch; while open (and draft) the member may edit their slots. */
  registrationOpen: boolean
  baseAmount: number
  durationMonths: number
  startMonth: string
  slotsPerMonth: number
  shareCount: number
  /** shareCount * baseAmount */
  monthlyDue: number
  /**
   * Circle month being collected (moves forward on the 27th); <1 before the
   * first window, >durationMonths after the last.
   */
  currentMonth: number
  /** Whether currentMonth's collection window (27th → 5th) is open now. */
  collectionOpen: boolean
  months: MemberMonth[]
  overdueCount: number
  pendingCount: number
  /** Whole months the member can still submit (unpaid minus pending). */
  payableMonths: number
  payouts: MemberPayout[]
}

export interface MemberCircleDetail extends MemberCircle {
  payments: MemberPayment[]
}

type Allocation = typeof allocation.$inferSelect

interface MembershipRow {
  id: string
  status: MembershipStatus
  reviewNote: string | null
  circle: typeof circle.$inferSelect
  shares: Array<
    typeof share.$inferSelect & { payout: typeof payout.$inferSelect | null }
  >
  allocations: Allocation[]
  payments: Array<typeof payment.$inferSelect & { allocations: Allocation[] }>
}

const membershipWith = {
  circle: true,
  shares: { with: { payout: true } },
  allocations: true,
  payments: { with: { allocations: true } },
} as const

async function findMembership(
  membershipId: string,
  userId: string
): Promise<MembershipRow> {
  const row = await db.query.membership.findFirst({
    where: and(eq(membership.id, membershipId), eq(membership.userId, userId)),
    with: membershipWith,
  })
  if (!row) throw new Error("forbidden")
  return row
}

/**
 * Dry-runs every pending payment on top of the approved allocations, the same
 * way the manager's approval will allocate them. Throws DomainError codes.
 */
function projectPending(
  row: MembershipRow,
  monthlyDue: number
): Array<{ month: number; amount: number }> {
  const projected = row.allocations.map((a) => ({
    month: a.month,
    amount: a.amount,
  }))
  for (const p of row.payments) {
    if (p.status !== "pending") continue
    projected.push(
      ...allocatePayment({
        amount: p.amount,
        monthlyDue,
        durationMonths: row.circle.durationMonths,
        existing: projected,
      })
    )
  }
  return projected
}

function toMemberCircle(row: MembershipRow, now: Date): MemberCircle {
  const { circle } = row
  const shareCount = row.shares.length
  const monthlyDue = shareCount * circle.baseAmount
  const collection = collectionAt(circle.startMonth, now)
  const states = monthStates({
    monthlyDue,
    durationMonths: circle.durationMonths,
    collection,
    allocations: row.allocations,
  })
  const paid = paidByMonth(row.allocations, circle.durationMonths)
  const months = states.map((state, i) => ({
    month: i + 1,
    calendarMonth: calendarMonth(circle.startMonth, i + 1),
    state,
    paid: paid[i],
  }))

  let payableMonths = 0
  if (
    row.status === "approved" &&
    circle.status !== "draft" &&
    monthlyDue > 0
  ) {
    try {
      const covered = paidByMonth(
        projectPending(row, monthlyDue),
        circle.durationMonths
      )
      const remaining = covered.reduce(
        (sum, p) => sum + Math.max(0, monthlyDue - p),
        0
      )
      payableMonths = Math.floor(remaining / monthlyDue)
    } catch {
      payableMonths = 0
    }
  }

  return {
    membershipId: row.id,
    membershipStatus: row.status,
    reviewNote: row.reviewNote,
    circleName: circle.name,
    circleStatus: circle.status,
    registrationOpen: circle.registrationOpen,
    baseAmount: circle.baseAmount,
    durationMonths: circle.durationMonths,
    startMonth: circle.startMonth,
    slotsPerMonth: circle.slotsPerMonth,
    shareCount,
    monthlyDue,
    currentMonth: collection.month,
    collectionOpen: collection.open,
    months,
    overdueCount: states.filter((s) => s === "overdue").length,
    pendingCount: row.payments.filter((p) => p.status === "pending").length,
    payableMonths,
    payouts: row.shares
      .map((s) => ({
        shareId: s.id,
        month: s.payoutMonth,
        calendarMonth:
          s.payoutMonth === null
            ? null
            : calendarMonth(circle.startMonth, s.payoutMonth),
        amount: s.payout?.amount ?? circle.baseAmount * circle.durationMonths,
        sentAt: s.payout?.sentAt ?? null,
        proofPath: s.payout?.proofPath ?? null,
      }))
      .sort((a, b) => (a.month ?? Infinity) - (b.month ?? Infinity)),
  }
}

/** Every membership of a user, newest circle first (web app and Telegram bot). */
export async function loadMemberCircles(
  userId: string
): Promise<MemberCircle[]> {
  const rows = await db.query.membership.findMany({
    where: eq(membership.userId, userId),
    with: membershipWith,
  })
  const now = new Date()
  return rows
    .sort((a, b) => b.circle.createdAt.getTime() - a.circle.createdAt.getTime())
    .map((row) => toMemberCircle(row, now))
}

/** Every membership of the signed-in user, newest circle first. */
export const getMyCircles = createServerFn({ method: "GET" }).handler(
  async (): Promise<MemberCircle[]> => {
    const session = await requireUser()
    return loadMemberCircles(session.user.id)
  }
)

/** One membership of the signed-in user, with payment history. */
export const getMyCircle = createServerFn({ method: "GET" })
  .validator(z.object({ membershipId: z.string().min(1) }))
  .handler(async ({ data }): Promise<MemberCircleDetail> => {
    const session = await requireUser()
    const row = await findMembership(data.membershipId, session.user.id)
    return {
      ...toMemberCircle(row, new Date()),
      payments: row.payments
        .map((p) => ({
          id: p.id,
          amount: p.amount,
          status: p.status,
          submittedAt: p.submittedAt,
          receiptPath: p.receiptPath,
          note: p.note,
          reviewNote: p.reviewNote,
          months: p.allocations.map((a) => a.month).sort((a, b) => a - b),
        }))
        .sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime()),
    }
  })

const submitFields = z.object({
  membershipId: z.string().min(1),
  months: z.coerce.number().int().positive(),
  note: z.string().trim().max(500).optional(),
})

/**
 * Member action, also used by the Telegram bot (receipt photo sent in chat):
 * stores a pending payment of `months * monthlyDue` for the user's own
 * membership. Returns the payment id.
 * Errors: forbidden, membership_not_approved, circle_not_active, invalid_file,
 * DomainError codes (e.g. more months than are left to pay).
 */
export async function submitPaymentAs(
  userId: string,
  input: { membershipId: string; months: number; note?: string; receipt: File }
): Promise<string> {
  const fields = submitFields.safeParse(input)
  if (!fields.success) throw new Error("invalid_input")
  const row = await findMembership(fields.data.membershipId, userId)
  if (row.status !== "approved") throw new Error("membership_not_approved")
  if (row.circle.status === "draft") throw new Error("circle_not_active")
  const monthlyDue = row.shares.length * row.circle.baseAmount
  const amount = fields.data.months * monthlyDue
  allocatePayment({
    amount,
    monthlyDue,
    durationMonths: row.circle.durationMonths,
    existing: projectPending(row, monthlyDue),
  })

  const receiptPath = await saveUpload(input.receipt, "receipts")
  const [created] = await db
    .insert(payment)
    .values({
      membershipId: row.id,
      amount,
      receiptPath,
      note: fields.data.note || null,
    })
    .returning({ id: payment.id })
  notify({ type: "payment_submitted", paymentId: created.id })
  return created.id
}

/**
 * FormData: membershipId, months (count of months covered), receipt (File),
 * note (optional). Amount = months * monthlyDue; stored as a pending payment.
 */
export const submitPayment = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    if (!(data instanceof FormData)) throw new Error("invalid_input")
    return data
  })
  .handler(async ({ data }) => {
    const session = await requireUser()
    const receipt = data.get("receipt")
    if (!(receipt instanceof File)) throw new Error("invalid_file")
    const note = data.get("note")
    await submitPaymentAs(session.user.id, {
      membershipId: String(data.get("membershipId") ?? ""),
      months: Number(data.get("months")),
      note: typeof note === "string" ? note : undefined,
      receipt,
    })
  })

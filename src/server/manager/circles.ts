import { createServerFn } from "@tanstack/react-start"
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm"
import { z } from "zod"

import { db } from "@/db"
import type { CircleStatus, MembershipStatus } from "@/db/schema"
import {
  circle,
  generateInviteCode,
  membership,
  payout,
  share,
} from "@/db/schema"
import {
  assertCanAssign,
  assertCircleChangeFits,
  assertScheduleComplete,
  calendarMonth,
  circleCalculator,
  circleStage,
  collectionAt,
  collectionWindow,
  daysUntil,
  monthStates,
  paidByMonth,
  plannedDeductions,
  recordedDeductions,
  slotAvailability,
  withPendingPayments,
} from "@/server/domain"
import type {
  CircleCalculation,
  CircleStage,
  MonthAvailability,
  MonthState,
} from "@/server/domain"
import { requireUser } from "@/server/guard"
import type { BankAccount } from "@/lib/saudi-banks"
import { bankAccountsFor } from "@/server/iban"
import {
  approveMembershipAs,
  loadDraftMembership,
  rejectMembershipAs,
  sendPayout,
  swapShareMonths,
} from "@/server/manager/circles-core"
import { loadPendingPayments } from "@/server/manager/payments-core"
import type { ReviewPayment } from "@/server/manager/payments-core"
import { remindedToday } from "@/server/manager/reminders-core"
import { monthSummary } from "@/lib/circle-month"
import type { MonthSummary } from "@/lib/circle-month"

export interface CircleSummary {
  id: string
  name: string
  status: CircleStatus
  baseAmount: number
  durationMonths: number
  startMonth: string
  slotsPerMonth: number
  /** slotsPerMonth * durationMonths */
  capacity: number
  /** null = unlimited. */
  maxSlotsPerPerson: number | null
  registrationOpen: boolean
  /** Code of the public registration link. */
  inviteCode: string
  /**
   * Circle month being collected (moves forward on the 27th); may be <1
   * before the first window or >duration after the last.
   */
  currentMonth: number
  /** Whether currentMonth's collection window (27th → 5th) is open now. */
  collectionOpen: boolean
  /** Shares of pending + approved memberships (slots held). */
  totalShares: number
  /** Slots held by approved memberships. */
  approvedSlots: number
  /** Slots held by pending registrations. */
  pendingSlots: number
  /** Memberships that are not rejected. */
  memberCount: number
  approvedCount: number
  pendingRegistrations: number
  pendingPayments: number
}

export interface CircleMember {
  membershipId: string
  userId: string
  name: string
  phone: string | null
  status: MembershipStatus
  shareCount: number
  monthlyDue: number
  /** Index 0 = month 1. */
  paid: number[]
  /**
   * Contribution kept (or to be kept) back from this member's payouts, so not
   * collected in cash. Index 0 = month 1.
   */
  deducted: number[]
  states: MonthState[]
  /** `paid` as it would be if every pending payment were approved. */
  projectedPaid: number[]
  pendingPayments: number
  /** The manager already sent this member a reminder today (one a day). */
  remindedToday: boolean
}

export interface CircleShare {
  id: string
  membershipId: string
  memberName: string
  /** Recipient's bank account, when they set one. */
  bankAccount: BankAccount | null
  membershipStatus: MembershipStatus
  payoutMonth: number | null
  /** What to send now: the full payout minus `deduction`. */
  netAmount: number
  /** The member's unpaid contribution for the payout month, kept back here. */
  deduction: number
  /** The member transferred their contribution for the payout month. */
  contributionPaid: boolean
  /** A payment under review could change netAmount; decide it first. */
  needsReview: boolean
  payout: {
    /** What was sent, after `deducted`. */
    amount: number
    deducted: number
    sentAt: Date
    proofPath: string | null
    note: string | null
  } | null
}

export interface CircleDetail {
  circle: Pick<
    CircleSummary,
    | "id"
    | "name"
    | "status"
    | "baseAmount"
    | "durationMonths"
    | "startMonth"
    | "slotsPerMonth"
    | "capacity"
    | "maxSlotsPerPerson"
    | "registrationOpen"
    | "inviteCode"
  >
  currentMonth: number
  collectionOpen: boolean
  /** Days until currentMonth's window closes (0 = last day, <0 = closed). */
  daysLeft: number
  stage: CircleStage
  /** Shares of pending + approved memberships. */
  totalShares: number
  /** Same as circle.slotsPerMonth. */
  perMonth: number
  calculator: CircleCalculation
  /** Per-month slots held by pending + approved shares. */
  availability: MonthAvailability[]
  pendingPayments: number
  /** All non-deleted memberships, rejected ones included (see `status`). */
  members: CircleMember[]
  shares: CircleShare[]
  /** People who can still be added (not in the circle, not disabled). */
  candidates: Array<{ id: string; name: string; phone: string | null }>
}

async function loadCircle(circleId: string) {
  const row = await db.query.circle.findFirst({
    where: eq(circle.id, circleId),
  })
  if (!row) throw new Error("not_found")
  return row
}

async function loadSummaries(now: Date): Promise<CircleSummary[]> {
  const rows = await db.query.circle.findMany({
    orderBy: [desc(circle.createdAt)],
    with: {
      memberships: {
        columns: { id: true, status: true },
        with: {
          shares: { columns: { id: true } },
          payments: {
            columns: { id: true },
            where: (p) => eq(p.status, "pending"),
          },
        },
      },
    },
  })
  return rows.map((c) => {
    const collection = collectionAt(c.startMonth, now)
    const held = c.memberships.filter((m) => m.status !== "rejected")
    const slots = (status: MembershipStatus) =>
      c.memberships
        .filter((m) => m.status === status)
        .reduce((n, m) => n + m.shares.length, 0)
    return {
      id: c.id,
      name: c.name,
      status: c.status,
      baseAmount: c.baseAmount,
      durationMonths: c.durationMonths,
      startMonth: c.startMonth,
      slotsPerMonth: c.slotsPerMonth,
      capacity: c.slotsPerMonth * c.durationMonths,
      maxSlotsPerPerson: c.maxSlotsPerPerson,
      registrationOpen: c.registrationOpen,
      inviteCode: c.inviteCode,
      currentMonth: collection.month,
      collectionOpen: collection.open,
      totalShares: held.reduce((n, m) => n + m.shares.length, 0),
      approvedSlots: slots("approved"),
      pendingSlots: slots("pending"),
      memberCount: held.length,
      approvedCount: c.memberships.filter((m) => m.status === "approved")
        .length,
      pendingRegistrations: c.memberships.filter((m) => m.status === "pending")
        .length,
      pendingPayments: c.memberships.reduce((n, m) => n + m.payments.length, 0),
    }
  })
}

const circleParams = {
  name: z.string().trim().min(1).max(100),
  baseAmount: z.number().int().positive().max(10_000_000),
  durationMonths: z.number().int().min(2).max(120),
  slotsPerMonth: z.number().int().min(1).max(1000),
  startMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  /** null = unlimited. */
  maxSlotsPerPerson: z.number().int().min(1).max(1000).nullable(),
  registrationOpen: z.boolean(),
}

const MAX_CAPACITY = 5000

function assertCapacity(slotsPerMonth: number, durationMonths: number) {
  if (slotsPerMonth * durationMonths > MAX_CAPACITY)
    throw new Error("invalid_input")
}

/** Also returns the invite code for the registration link. */
export const createCircle = createServerFn({ method: "POST" })
  .validator(
    z.object({
      ...circleParams,
      slotsPerMonth: circleParams.slotsPerMonth.default(1),
      maxSlotsPerPerson: circleParams.maxSlotsPerPerson.default(null),
      registrationOpen: circleParams.registrationOpen.default(true),
    })
  )
  .handler(async ({ data }): Promise<{ id: string; inviteCode: string }> => {
    await requireUser({ role: "admin" })
    circleCalculator(data)
    assertCapacity(data.slotsPerMonth, data.durationMonths)
    const [row] = await db
      .insert(circle)
      .values(data)
      .returning({ id: circle.id, inviteCode: circle.inviteCode })
    return row
  })

/**
 * Any subset of the fields. baseAmount, durationMonths, slotsPerMonth and
 * startMonth only change while the circle is a draft, and only if the existing
 * shares still fit (change_conflicts_shares otherwise).
 */
export const updateCircle = createServerFn({ method: "POST" })
  .validator(
    z
      .object({ circleId: z.string().min(1) })
      .extend(z.object(circleParams).partial().shape)
  )
  .handler(async ({ data }) => {
    await requireUser({ role: "admin" })
    const { circleId, ...patch } = data
    const row = await loadCircle(circleId)
    if (row.status === "completed") throw new Error("circle_completed")
    const next = { ...row, ...patch }
    const structural =
      next.baseAmount !== row.baseAmount ||
      next.durationMonths !== row.durationMonths ||
      next.slotsPerMonth !== row.slotsPerMonth ||
      next.startMonth !== row.startMonth
    if (structural) {
      if (row.status !== "draft") throw new Error("circle_not_draft")
      circleCalculator(next)
      assertCapacity(next.slotsPerMonth, next.durationMonths)
      const held = await db
        .select({ payoutMonth: share.payoutMonth })
        .from(share)
        .where(eq(share.circleId, row.id))
      assertCircleChangeFits(
        held.map((s) => s.payoutMonth),
        next.durationMonths,
        next.slotsPerMonth
      )
    }
    await db.update(circle).set(patch).where(eq(circle.id, row.id))
  })

export const setRegistrationOpen = createServerFn({ method: "POST" })
  .validator(z.object({ circleId: z.string().min(1), open: z.boolean() }))
  .handler(async ({ data }) => {
    await requireUser({ role: "admin" })
    const row = await loadCircle(data.circleId)
    await db
      .update(circle)
      .set({ registrationOpen: data.open })
      .where(eq(circle.id, row.id))
  })

/** Invalidates the old registration link. */
export const regenerateInviteCode = createServerFn({ method: "POST" })
  .validator(z.object({ circleId: z.string().min(1) }))
  .handler(async ({ data }): Promise<{ inviteCode: string }> => {
    await requireUser({ role: "admin" })
    const row = await loadCircle(data.circleId)
    const inviteCode = generateInviteCode()
    await db.update(circle).set({ inviteCode }).where(eq(circle.id, row.id))
    return { inviteCode }
  })

async function loadCircleDetail(
  circleId: string,
  now: Date
): Promise<CircleDetail> {
  const row = await db.query.circle.findFirst({
    where: eq(circle.id, circleId),
    with: {
      memberships: {
        with: {
          user: true,
          shares: { with: { payout: true } },
          allocations: { columns: { month: true, amount: true } },
          payments: {
            columns: { id: true, amount: true },
            where: (p) => eq(p.status, "pending"),
          },
        },
      },
    },
  })
  if (!row) throw new Error("not_found")
  const collection = collectionAt(row.startMonth, now)
  const reminded = await remindedToday(
    row.memberships.map((m) => m.id),
    now
  )
  const memberships = [...row.memberships].sort((a, b) =>
    a.user.name.localeCompare(b.user.name)
  )
  const planned = new Map(
    memberships.map((m) => [
      m.id,
      plannedDeductions({
        baseAmount: row.baseAmount,
        durationMonths: row.durationMonths,
        allocations: m.allocations,
        shares: m.shares,
      }),
    ])
  )
  const members: CircleMember[] = memberships.map((m) => {
    const deductions = [
      ...recordedDeductions(m.shares),
      ...(planned.get(m.id) ?? []),
    ]
    const monthlyDue = m.shares.length * row.baseAmount
    return {
      membershipId: m.id,
      userId: m.userId,
      name: m.user.name,
      phone: m.user.displayUsername ?? m.user.username,
      status: m.status,
      shareCount: m.shares.length,
      monthlyDue,
      paid: paidByMonth(m.allocations, row.durationMonths),
      deducted: paidByMonth(deductions, row.durationMonths),
      states: monthStates({
        monthlyDue,
        durationMonths: row.durationMonths,
        collection,
        allocations: m.allocations,
        deductions,
      }),
      projectedPaid: paidByMonth(
        withPendingPayments({
          allocations: [...m.allocations, ...recordedDeductions(m.shares)],
          pendingAmounts: m.payments.map((p) => p.amount),
          monthlyDue,
          durationMonths: row.durationMonths,
        }),
        row.durationMonths
      ),
      pendingPayments: m.payments.length,
      remindedToday: reminded.has(m.id),
    }
  })
  const accounts = await bankAccountsFor(memberships.map((m) => m.userId))
  const shares: CircleShare[] = memberships.flatMap((m) => {
    const paid = paidByMonth(m.allocations, row.durationMonths)
    const monthlyDue = m.shares.length * row.baseAmount
    return [...m.shares]
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((s) => {
        const deduction =
          planned.get(m.id)?.find((d) => d.shareId === s.id)?.amount ?? 0
        return {
          id: s.id,
          membershipId: m.id,
          memberName: m.user.name,
          bankAccount: accounts.get(m.userId) ?? null,
          membershipStatus: m.status,
          payoutMonth: s.payoutMonth,
          netAmount: row.baseAmount * row.durationMonths - deduction,
          deduction,
          contributionPaid:
            s.payoutMonth !== null && paid[s.payoutMonth - 1] >= monthlyDue,
          needsReview: deduction > 0 && m.payments.length > 0,
          payout: s.payout
            ? {
                amount: s.payout.amount,
                deducted: s.payout.deducted,
                sentAt: s.payout.sentAt,
                proofPath: s.payout.proofPath,
                note: s.payout.note,
              }
            : null,
        }
      })
  })
  const memberIds = new Set(memberships.map((m) => m.userId))
  const people = await db.query.user.findMany({
    columns: {
      id: true,
      name: true,
      username: true,
      displayUsername: true,
      banned: true,
    },
  })
  const candidates = people
    .filter((p) => !memberIds.has(p.id) && p.banned !== true)
    .map((p) => ({
      id: p.id,
      name: p.name,
      phone: p.displayUsername ?? p.username,
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
  return {
    circle: {
      id: row.id,
      name: row.name,
      status: row.status,
      baseAmount: row.baseAmount,
      durationMonths: row.durationMonths,
      startMonth: row.startMonth,
      slotsPerMonth: row.slotsPerMonth,
      capacity: row.slotsPerMonth * row.durationMonths,
      maxSlotsPerPerson: row.maxSlotsPerPerson,
      registrationOpen: row.registrationOpen,
      inviteCode: row.inviteCode,
    },
    currentMonth: collection.month,
    collectionOpen: collection.open,
    daysLeft: daysUntil(
      collectionWindow(calendarMonth(row.startMonth, collection.month)).closes,
      now
    ),
    stage:
      row.status === "active"
        ? circleStage(
            members
              .filter((m) => m.status === "approved")
              .flatMap((m) => m.states.slice(collection.month - 1)[0] ?? []),
            shares
              .filter((s) => s.payoutMonth === collection.month)
              .map((s) => s.payout !== null)
          )
        : "collecting",
    totalShares: shares.length,
    perMonth: row.slotsPerMonth,
    calculator: circleCalculator(row),
    availability: slotAvailability({
      startMonth: row.startMonth,
      durationMonths: row.durationMonths,
      slotsPerMonth: row.slotsPerMonth,
      heldMonths: shares.map((s) => s.payoutMonth),
    }),
    pendingPayments: members.reduce((n, m) => n + m.pendingPayments, 0),
    members,
    shares,
    candidates,
  }
}

export const getCircle = createServerFn({ method: "GET" })
  .validator(z.object({ circleId: z.string().min(1) }))
  .handler(async ({ data }): Promise<CircleDetail> => {
    await requireUser({ role: "admin" })
    return loadCircleDetail(data.circleId, new Date())
  })

/** Everything the manager's home shows. */
export interface ManagerHome {
  circles: Array<CircleSummary & { month: MonthSummary | null }>
  /** Receipts waiting for review, oldest first. */
  receipts: ReviewPayment[]
}

/** All circles, each running one with its month in numbers, and open receipts. */
export const getManagerHome = createServerFn({ method: "GET" }).handler(
  async (): Promise<ManagerHome> => {
    await requireUser({ role: "admin" })
    const now = new Date()
    const [circles, receipts] = await Promise.all([
      loadSummaries(now),
      loadPendingPayments(),
    ])
    return {
      circles: await Promise.all(
        circles.map(async (c) => ({
          ...c,
          month:
            c.status === "active"
              ? monthSummary(await loadCircleDetail(c.id, now))
              : null,
        }))
      ),
      receipts,
    }
  }
)

const shareCount = z.number().int().min(1).max(100)

export const addMembership = createServerFn({ method: "POST" })
  .validator(
    z.object({
      circleId: z.string().min(1),
      userId: z.string().min(1),
      shares: shareCount,
    })
  )
  .handler(async ({ data }) => {
    const session = await requireUser({ role: "admin" })
    const row = await loadCircle(data.circleId)
    if (row.status !== "draft") throw new Error("circle_not_draft")
    const existing = await db.query.membership.findFirst({
      where: and(
        eq(membership.circleId, row.id),
        eq(membership.userId, data.userId)
      ),
    })
    if (existing) throw new Error("already_member")
    await db.transaction(async (tx) => {
      const [m] = await tx
        .insert(membership)
        .values({
          circleId: row.id,
          userId: data.userId,
          status: "approved",
          reviewedAt: new Date(),
          reviewedBy: session.user.id,
        })
        .returning({ id: membership.id })
      await tx.insert(share).values(
        Array.from({ length: data.shares }, () => ({
          circleId: row.id,
          membershipId: m.id,
        }))
      )
    })
  })

/**
 * Draft only. Growing adds unassigned shares; shrinking removes unassigned
 * shares first, then the ones with the latest payout month.
 */
export const setShareCount = createServerFn({ method: "POST" })
  .validator(z.object({ membershipId: z.string().min(1), shares: shareCount }))
  .handler(async ({ data }) => {
    await requireUser({ role: "admin" })
    const m = await loadDraftMembership(data.membershipId)
    const diff = data.shares - m.shares.length
    if (diff > 0) {
      await db.insert(share).values(
        Array.from({ length: diff }, () => ({
          circleId: m.circleId,
          membershipId: m.id,
        }))
      )
    } else if (diff < 0) {
      const removable = [...m.shares]
        .sort(
          (a, b) => (b.payoutMonth ?? Infinity) - (a.payoutMonth ?? Infinity)
        )
        .slice(0, -diff)
        .map((s) => s.id)
      await db.delete(share).where(inArray(share.id, removable))
    }
  })

export const removeMembership = createServerFn({ method: "POST" })
  .validator(z.object({ membershipId: z.string().min(1) }))
  .handler(async ({ data }) => {
    await requireUser({ role: "admin" })
    const m = await loadDraftMembership(data.membershipId)
    if (m.payments.length > 0) throw new Error("membership_has_payments")
    await db.delete(membership).where(eq(membership.id, m.id))
  })

/**
 * Sets (month) or clears (null) a share's payout month. Locked once the share
 * was paid out; on an active circle, past months can neither be left nor taken.
 */
export const assignShare = createServerFn({ method: "POST" })
  .validator(
    z.object({ shareId: z.string().min(1), month: z.number().int().nullable() })
  )
  .handler(async ({ data }) => {
    await requireUser({ role: "admin" })
    const target = await db.query.share.findFirst({
      where: eq(share.id, data.shareId),
      with: { circle: true, payout: { columns: { id: true } } },
    })
    if (!target) throw new Error("not_found")
    const c = target.circle
    if (c.status === "completed") throw new Error("circle_completed")
    if (target.payout) throw new Error("share_paid_out")
    if (c.status === "active") {
      const current = collectionAt(c.startMonth, new Date()).month
      if (target.payoutMonth !== null && target.payoutMonth < current) {
        throw new Error("month_passed")
      }
      if (data.month !== null && data.month < current)
        throw new Error("month_passed")
    }
    if (data.month !== null) {
      const others = await db.query.share.findMany({
        columns: { payoutMonth: true },
        where: and(eq(share.circleId, c.id), ne(share.id, target.id)),
      })
      assertCanAssign(
        data.month,
        others.map((s) => s.payoutMonth),
        c.durationMonths,
        c.slotsPerMonth
      )
    }
    await db
      .update(share)
      .set({ payoutMonth: data.month })
      .where(eq(share.id, target.id))
  })

/** Two shares trade payout months; see swapShareMonths. */
export const swapShares = createServerFn({ method: "POST" })
  .validator(
    z.object({ shareId: z.string().min(1), withShareId: z.string().min(1) })
  )
  .handler(async ({ data }) => {
    await requireUser({ role: "admin" })
    await swapShareMonths({ ...data, now: new Date() })
  })

export const activateCircle = createServerFn({ method: "POST" })
  .validator(z.object({ circleId: z.string().min(1) }))
  .handler(async ({ data }) => {
    await requireUser({ role: "admin" })
    const row = await loadCircle(data.circleId)
    if (row.status !== "draft") throw new Error("circle_not_draft")
    // Approved shares only: a pending registration blocks activation until reviewed.
    const approved = await db
      .select({ payoutMonth: share.payoutMonth })
      .from(share)
      .innerJoin(membership, eq(membership.id, share.membershipId))
      .where(and(eq(share.circleId, row.id), eq(membership.status, "approved")))
    assertScheduleComplete(
      approved.map((s) => s.payoutMonth),
      row.durationMonths,
      row.slotsPerMonth
    )
    await db
      .update(circle)
      .set({ status: "active" })
      .where(eq(circle.id, row.id))
  })

/** Active → completed, allowed once every share has been paid out. */
export const completeCircle = createServerFn({ method: "POST" })
  .validator(z.object({ circleId: z.string().min(1) }))
  .handler(async ({ data }) => {
    await requireUser({ role: "admin" })
    const row = await loadCircle(data.circleId)
    if (row.status !== "active") throw new Error("circle_not_active")
    const unpaid = await db
      .select({ id: share.id })
      .from(share)
      .leftJoin(payout, eq(payout.shareId, share.id))
      .where(and(eq(share.circleId, row.id), isNull(payout.id)))
      .limit(1)
    if (unpaid.length > 0) throw new Error("payouts_pending")
    await db
      .update(circle)
      .set({ status: "completed" })
      .where(eq(circle.id, row.id))
  })

/** FormData: membershipId, month, amount (as shown to the manager), proof? (image/PDF). */
export const markPayoutSent = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    if (!(data instanceof FormData)) throw new Error("invalid_input")
    return data
  })
  .handler(async ({ data }) => {
    await requireUser({ role: "admin" })
    const proof = data.get("proof")
    await sendPayout({
      membershipId: String(data.get("membershipId") ?? ""),
      month: Number(data.get("month")),
      expectedAmount: Number(data.get("amount")),
      proof: proof instanceof File && proof.size > 0 ? proof : null,
    })
  })

export interface Registration {
  membershipId: string
  userId: string
  name: string
  phone: string | null
  status: MembershipStatus
  createdAt: Date
  reviewedAt: Date | null
  reviewNote: string | null
  slotCount: number
  /** slotCount * baseAmount */
  monthlyDue: number
  /** One entry per slot, earliest month first. */
  slots: Array<{
    shareId: string
    month: number | null
    calendarMonth: string | null
  }>
}

/** Memberships of a circle with their slots, oldest first. */
export const listRegistrations = createServerFn({ method: "GET" })
  .validator(
    z.object({
      circleId: z.string().min(1),
      status: z.enum(["pending", "approved", "rejected"]).optional(),
    })
  )
  .handler(async ({ data }): Promise<Registration[]> => {
    await requireUser({ role: "admin" })
    const c = await loadCircle(data.circleId)
    const rows = await db.query.membership.findMany({
      where: data.status
        ? and(eq(membership.circleId, c.id), eq(membership.status, data.status))
        : eq(membership.circleId, c.id),
      orderBy: [membership.createdAt],
      with: {
        user: {
          columns: { name: true, username: true, displayUsername: true },
        },
        shares: { columns: { id: true, payoutMonth: true } },
      },
    })
    return rows.map((m) => ({
      membershipId: m.id,
      userId: m.userId,
      name: m.user.name,
      phone: m.user.displayUsername ?? m.user.username,
      status: m.status,
      createdAt: m.createdAt,
      reviewedAt: m.reviewedAt,
      reviewNote: m.reviewNote,
      slotCount: m.shares.length,
      monthlyDue: m.shares.length * c.baseAmount,
      slots: [...m.shares]
        .sort(
          (a, b) => (a.payoutMonth ?? Infinity) - (b.payoutMonth ?? Infinity)
        )
        .map((s) => ({
          shareId: s.id,
          month: s.payoutMonth,
          calendarMonth:
            s.payoutMonth === null
              ? null
              : calendarMonth(c.startMonth, s.payoutMonth),
        })),
    }))
  })
export const approveMembership = createServerFn({ method: "POST" })
  .validator(z.object({ membershipId: z.string().min(1) }))
  .handler(async ({ data }) => {
    const session = await requireUser({ role: "admin" })
    await approveMembershipAs(session.user.id, data.membershipId)
  })

/**
 * Pending or approved → rejected; deletes the membership's shares so its slots
 * free up. Draft circles only, and not once the member has payments.
 */
export const rejectMembership = createServerFn({ method: "POST" })
  .validator(
    z.object({
      membershipId: z.string().min(1),
      note: z.string().trim().max(500).optional(),
    })
  )
  .handler(async ({ data }) => {
    const session = await requireUser({ role: "admin" })
    await rejectMembershipAs(
      session.user.id,
      data.membershipId,
      data.note ?? null
    )
  })

/**
 * Draft only. Deletes one slot; use rejectMembership to drop the last one.
 * Errors: not_found, circle_not_draft, last_share.
 */
export const removeShare = createServerFn({ method: "POST" })
  .validator(z.object({ shareId: z.string().min(1) }))
  .handler(async ({ data }) => {
    await requireUser({ role: "admin" })
    const target = await db.query.share.findFirst({
      where: eq(share.id, data.shareId),
      with: { circle: true },
    })
    if (!target) throw new Error("not_found")
    if (target.circle.status !== "draft") throw new Error("circle_not_draft")
    const siblings = await db
      .select({ id: share.id })
      .from(share)
      .where(eq(share.membershipId, target.membershipId))
    if (siblings.length <= 1) throw new Error("last_share")
    await db.delete(share).where(eq(share.id, target.id))
  })

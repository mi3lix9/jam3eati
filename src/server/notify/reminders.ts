/**
 * Scheduled payment reminders. Runs in the worker process (scripts/worker.ts):
 * every day at 10:00 Riyadh time it checks each approved membership of an
 * active circle and sends a payment reminder for the circle month being
 * collected, repeated daily until that month is covered. It keeps checking
 * every 15 minutes until 14:00, so a gateway outage at 10:00 only delays the
 * reminder. The reminder_log table (one row per membership, month, kind and
 * day) guarantees restarts and overlapping ticks never send twice.
 *
 * Rules, on the Riyadh calendar (window = 27th → 5th, see domain.ts):
 * - window_open:    27th–2nd, month not fully covered
 * - window_closing: 3rd–5th, month not fully covered
 * - overdue:        6th–26th, for the month whose window just closed
 * - turn:           instead of all of the above when the month is one of the
 *                   member's payout months and its contribution is deducted
 *                   from the payout: tells them what they will receive, and
 *                   never asks for a transfer (sent once per month, not daily)
 * - iban_missing:   from the 27th, when the month being collected is one of
 *                   the member's payout months and they have no IBAN
 *                   (sent once per month, not daily)
 * "Covered" counts approved allocations, contributions kept back from sent
 * payouts, and pending payments (already paid, awaiting review). Only the current collection month is ever considered, so
 * the first deploy does not replay old reminders.
 */
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { reminderLog } from "@/db/schema"
import {
  COLLECTION_CLOSES_DAY,
  COLLECTION_OPENS_DAY,
  collectionAt,
  paidByMonth,
  riyadhDay,
  withPendingPayments,
  plannedDeductions,
  recordedDeductions,
} from "@/server/domain"

import { bankAccountsFor } from "@/server/iban"

import { dispatch } from "./dispatch"
import type { NotificationEvent } from "./events"

const TICK_MS = 15 * 60_000
const FIRST_TICK_MS = 10_000
const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000
/** Riyadh hours between which reminders go out: [from, until). */
const SEND_FROM_HOUR = 10
const SEND_UNTIL_HOUR = 14
/** The "closing soon" reminder starts this many days before the last day. */
const CLOSING_DAYS_BEFORE = 2

export type ReminderKind =
  "window_open" | "window_closing" | "overdue" | "turn" | "iban_missing"

export interface DueReminder {
  kind: ReminderKind
  /** Circle month (1-based). */
  month: number
}

/**
 * Which reminder (if any) is due for one membership at `now`. Pure.
 * `allocations` = approved payments and recorded deductions; `turnMonths` =
 * months whose contribution will be deducted from an unsent payout;
 * `pendingAmounts` = amounts of submitted, not yet reviewed payments.
 */
export function dueReminders(input: {
  now: Date
  startMonth: string
  durationMonths: number
  monthlyDue: number
  allocations: Array<{ month: number; amount: number }>
  turnMonths: number[]
  pendingAmounts: number[]
}): DueReminder[] {
  const { now, startMonth, durationMonths, monthlyDue } = input
  if (monthlyDue <= 0) return []
  const collection = collectionAt(startMonth, now)
  const month = collection.month
  if (month < 1 || month > durationMonths) return []

  const projected = withPendingPayments(input)
  if (paidByMonth(projected, durationMonths)[month - 1] >= monthlyDue) return []
  if (input.turnMonths.includes(month)) return [{ kind: "turn", month }]

  const day = new Date(now.getTime() + RIYADH_OFFSET_MS).getUTCDate()
  const closingFrom = COLLECTION_CLOSES_DAY - CLOSING_DAYS_BEFORE
  if (!collection.open) return [{ kind: "overdue", month }]
  if (day >= COLLECTION_OPENS_DAY || day < closingFrom) {
    return [{ kind: "window_open", month }]
  }
  return [{ kind: "window_closing", month }]
}

/**
 * The payment reminder the manager can send by hand at `now`: the same one the
 * daily run would send, or, once the last month has closed, an overdue
 * reminder for the earliest month still unpaid. null = nothing to remind, also
 * on the member's turn, when their payment is deducted from the payout. Pure.
 */
export function manualReminder(
  input: Parameters<typeof dueReminders>[0]
): DueReminder | null {
  const daily = dueReminders(input)
  if (daily.length > 0) return daily[0].kind === "turn" ? null : daily[0]
  const { monthlyDue, durationMonths } = input
  if (
    monthlyDue <= 0 ||
    collectionAt(input.startMonth, input.now).month <= durationMonths
  ) {
    return null
  }
  const paid = paidByMonth(withPendingPayments(input), durationMonths)
  const unpaid = paid.findIndex(
    (amount, i) => amount < monthlyDue && !input.turnMonths.includes(i + 1)
  )
  return unpaid === -1 ? null : { kind: "overdue", month: unpaid + 1 }
}

/**
 * Asks a member to add their IBAN when the month being collected is one of
 * their payout months (so the manager can transfer the payout). Pure.
 */
export function ibanReminders(input: {
  now: Date
  startMonth: string
  durationMonths: number
  payoutMonths: Array<number | null>
  hasIban: boolean
}): DueReminder[] {
  if (input.hasIban) return []
  const { month } = collectionAt(input.startMonth, input.now)
  if (month < 1 || month > input.durationMonths) return []
  return input.payoutMonths.includes(month)
    ? [{ kind: "iban_missing", month }]
    : []
}

/** Whether reminders may go out at `now` (10:00–14:00 Riyadh). Pure. */
export function inSendingHours(now: Date): boolean {
  const hour = new Date(now.getTime() + RIYADH_OFFSET_MS).getUTCHours()
  return hour >= SEND_FROM_HOUR && hour < SEND_UNTIL_HOUR
}

/**
 * reminder_log.day for a reminder: the Riyadh day for payment reminders (so
 * they repeat daily), "" for the once-a-month turn message and IBAN request.
 * Pure.
 */
export function reminderDay(kind: ReminderKind, now: Date): string {
  if (kind === "turn" || kind === "iban_missing") return ""
  return riyadhDay(now)
}

/** Milliseconds until the next quarter hour, so a tick lands on 10:00. Pure. */
export function msToNextTick(now: Date): number {
  return TICK_MS - (now.getTime() % TICK_MS)
}

export function toEvent(
  kind: ReminderKind,
  membershipId: string,
  month: number
): NotificationEvent {
  return {
    type: `reminder_${kind}` as const,
    membershipId,
    month,
  }
}

async function tick(now: Date): Promise<void> {
  if (!inSendingHours(now)) return
  const memberships = await db.query.membership.findMany({
    where: (t) => eq(t.status, "approved"),
    with: {
      circle: true,
      user: true,
      shares: { with: { payout: true } },
      allocations: true,
      payments: true,
    },
  })
  const accounts = await bankAccountsFor([
    ...new Set(memberships.map((m) => m.userId)),
  ])
  for (const m of memberships) {
    if (m.circle.status !== "active" || m.user.banned === true) continue
    try {
      const due = [
        ...dueReminders({
          now,
          startMonth: m.circle.startMonth,
          durationMonths: m.circle.durationMonths,
          monthlyDue: m.shares.length * m.circle.baseAmount,
          allocations: [...m.allocations, ...recordedDeductions(m.shares)],
          turnMonths: plannedDeductions({
            baseAmount: m.circle.baseAmount,
            durationMonths: m.circle.durationMonths,
            allocations: m.allocations,
            shares: m.shares,
          }).map((d) => d.month),
          pendingAmounts: m.payments
            .filter((p) => p.status === "pending")
            .map((p) => p.amount),
        }),
        ...ibanReminders({
          now,
          startMonth: m.circle.startMonth,
          durationMonths: m.circle.durationMonths,
          payoutMonths: m.shares.map((s) => s.payoutMonth),
          hasIban: accounts.has(m.userId),
        }),
      ]
      for (const { kind, month } of due) {
        const inserted = await db
          .insert(reminderLog)
          .values({
            membershipId: m.id,
            month,
            kind,
            day: reminderDay(kind, now),
          })
          .onConflictDoNothing()
          .returning({ id: reminderLog.id })
        if (inserted.length === 0) continue
        // Awaited (not notify()): if every delivery failed (gateway down),
        // forget the reminder so the next tick tries again.
        const result = await dispatch(toEvent(kind, m.id, month))
        if (result.attempted > 0 && result.failed === result.attempted) {
          await db.delete(reminderLog).where(eq(reminderLog.id, inserted[0].id))
        }
      }
    } catch (error) {
      console.error(`reminders: membership ${m.id} failed`, error)
    }
  }
}

/** Resolves after `ms`, or as soon as `signal` aborts. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve()
    const done = () => {
      clearTimeout(timer)
      signal.removeEventListener("abort", done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal.addEventListener("abort", done)
  })
}

export async function startReminders(signal: AbortSignal): Promise<void> {
  await sleep(FIRST_TICK_MS, signal)
  while (!signal.aborted) {
    try {
      await tick(new Date())
    } catch (error) {
      console.error("reminders: tick failed", error)
    }
    await sleep(msToNextTick(new Date()), signal)
  }
}

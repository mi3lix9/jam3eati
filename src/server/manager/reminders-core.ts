/**
 * Payment reminders the manager sends by hand. Same messages as the daily run
 * (src/server/notify/reminders.ts), at most one per member per Riyadh day.
 * Not a server-function file: see payments-core.ts for why logic lives apart.
 */
import { and, eq, inArray } from "drizzle-orm"

import { db } from "@/db"
import { reminderLog } from "@/db/schema"
import {
  plannedDeductions,
  recordedDeductions,
  riyadhDay,
} from "@/server/domain"
import { dispatch } from "@/server/notify/dispatch"
import { manualReminder, toEvent } from "@/server/notify/reminders"

const KIND = "manual"

export type RemindOutcome =
  | "sent"
  /** Already reminded by hand today. */
  | "already"
  /** Nothing unpaid, or the payment is waiting for review. */
  | "not_due"
  /** No enabled channel (WhatsApp/Telegram) reaches this member. */
  | "unreachable"
  /** Every delivery failed; can be tried again. */
  | "failed"

/** Which of these memberships already got a manual reminder today. */
export async function remindedToday(
  membershipIds: string[],
  now: Date
): Promise<Set<string>> {
  if (membershipIds.length === 0) return new Set()
  const rows = await db
    .select({ membershipId: reminderLog.membershipId })
    .from(reminderLog)
    .where(
      and(
        inArray(reminderLog.membershipId, membershipIds),
        eq(reminderLog.kind, KIND),
        eq(reminderLog.day, riyadhDay(now))
      )
    )
  return new Set(rows.map((r) => r.membershipId))
}

/**
 * Reminds the circle's members who owe money; `membershipIds` limits it to
 * those, e.g. only the late ones.
 * Returns an outcome for each approved membership considered.
 */
export async function sendManualReminders(input: {
  circleId: string
  membershipIds?: string[]
  now: Date
}): Promise<RemindOutcome[]> {
  const { circleId, membershipIds, now } = input
  const row = await db.query.circle.findFirst({
    where: (t) => eq(t.id, circleId),
    with: {
      memberships: {
        where: (t) => eq(t.status, "approved"),
        with: {
          shares: { with: { payout: true } },
          allocations: true,
          payments: true,
        },
      },
    },
  })
  if (!row) throw new Error("not_found")
  if (row.status !== "active") throw new Error("circle_not_active")
  const targets = row.memberships.filter(
    (m) => membershipIds === undefined || membershipIds.includes(m.id)
  )
  if (membershipIds !== undefined && targets.length === 0) {
    throw new Error("not_found")
  }

  // One at a time: the WhatsApp gateway paces its sends like a person typing.
  const reminded = await remindedToday(
    targets.map((m) => m.id),
    now
  )
  const outcomes: RemindOutcome[] = []
  for (const m of targets) {
    const due = manualReminder({
      now,
      startMonth: row.startMonth,
      durationMonths: row.durationMonths,
      monthlyDue: m.shares.length * row.baseAmount,
      allocations: [...m.allocations, ...recordedDeductions(m.shares)],
      turnMonths: plannedDeductions({
        baseAmount: row.baseAmount,
        durationMonths: row.durationMonths,
        allocations: m.allocations,
        shares: m.shares,
      }).map((d) => d.month),
      pendingAmounts: m.payments
        .filter((p) => p.status === "pending")
        .map((p) => p.amount),
    })
    if (due && reminded.has(m.id)) {
      outcomes.push("already")
      continue
    }
    outcomes.push(
      due
        ? await sendOnce(m.id, due.month, now, () =>
            dispatch(toEvent(due.kind, m.id, due.month))
          )
        : "not_due"
    )
  }
  return outcomes
}

/** Claims today's slot first, so double taps and two managers never send twice. */
async function sendOnce(
  membershipId: string,
  month: number,
  now: Date,
  send: () => ReturnType<typeof dispatch>
): Promise<RemindOutcome> {
  const claimed = await db
    .insert(reminderLog)
    .values({ membershipId, month, kind: KIND, day: riyadhDay(now) })
    .onConflictDoNothing()
    .returning({ id: reminderLog.id })
  if (claimed.length === 0) return "already"
  const release = () =>
    db.delete(reminderLog).where(eq(reminderLog.id, claimed[0].id))
  try {
    const result = await send()
    if (result.attempted > result.failed) return "sent"
    await release()
    return result.attempted === 0 ? "unreachable" : "failed"
  } catch (error) {
    console.error(`manual reminder for membership ${membershipId}`, error)
    await release()
    return "failed"
  }
}

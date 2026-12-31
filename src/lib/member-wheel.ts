/** Numbers behind the member's month wheel. Pure. */
import { calendarMonth, collectionWindow } from "@/server/domain"
import type { MonthState } from "@/server/domain"
import type { MemberCircle } from "@/server/member/circles"

/** A month's installment; "review" = a submitted payment covers it. */
export type InstallmentState = MonthState | "review"

/** The member's shares paid out in one month. */
export interface MemberTurn {
  shares: number
  amount: number
  /** Every share of the month was transferred. */
  received: boolean
}

export interface WheelMonth {
  month: number
  /** "YYYY-MM" */
  calendarMonth: string
  installment: InstallmentState
  /** null when the member receives nothing that month. */
  turn: MemberTurn | null
}

export interface MemberWheel {
  months: WheelMonth[]
  /** Earliest payout month with a transfer still to come. */
  next: {
    month: number
    /** Not yet transferred part of that month. */
    amount: number
    /** "YYYY-MM-DD": the window closes, then the manager transfers. */
    expected: string
    /** Days from today until `expected`; negative = waiting for the transfer. */
    days: number
  } | null
  /** At least one share, and all of them transferred. */
  allReceived: boolean
  received: number
  toReceive: number
  paid: number
  /** All installments, without those deducted from payouts. */
  toPay: number
  /** Unpaid installments due now, without those waiting for review. */
  owed: WheelMonth[]
  /** Days until the last month's window closes; negative = over. */
  daysToEnd: number
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)
}

export function memberWheel(circle: MemberCircle): MemberWheel {
  const { today, startMonth, durationMonths, monthlyDue, payouts } = circle
  const closes = (month: number) =>
    collectionWindow(calendarMonth(startMonth, month)).closes

  // Pending payments are applied to the earliest unpaid months, so the first
  // (unpaid − still payable) unpaid months are the ones under review. A month
  // already deducted from a sent payout is settled, not unpaid.
  const settled = (month: number) =>
    payouts.some((p) => p.month === month && p.sentAt && p.deducted > 0)
  const unpaid = circle.months.filter(
    (m) => m.state !== "paid" && !settled(m.month)
  )
  const inReview = new Set(
    circle.pendingCount > 0
      ? unpaid
          .slice(0, Math.max(0, unpaid.length - circle.payableMonths))
          .map((m) => m.month)
      : []
  )

  const months = circle.months.map((m): WheelMonth => {
    const shares = payouts.filter((p) => p.month === m.month)
    return {
      month: m.month,
      calendarMonth: m.calendarMonth,
      installment: inReview.has(m.month) ? "review" : m.state,
      turn:
        shares.length === 0
          ? null
          : {
              shares: shares.length,
              amount: shares.reduce((sum, p) => sum + p.amount, 0),
              received: shares.every((p) => p.sentAt !== null),
            },
    }
  })

  const nextMonth = months.find((m) => m.turn && !m.turn.received)?.month
  const sum = (list: typeof payouts) => list.reduce((n, p) => n + p.amount, 0)

  return {
    months,
    next:
      nextMonth === undefined
        ? null
        : {
            month: nextMonth,
            amount: sum(
              payouts.filter((p) => p.month === nextMonth && !p.sentAt)
            ),
            expected: closes(nextMonth),
            days: daysBetween(today, closes(nextMonth)),
          },
    allReceived: payouts.length > 0 && payouts.every((p) => p.sentAt !== null),
    received: sum(payouts.filter((p) => p.sentAt)),
    toReceive: sum(payouts),
    paid: circle.months.reduce((n, m) => n + m.paid, 0),
    toPay:
      monthlyDue * durationMonths - payouts.reduce((n, p) => n + p.deducted, 0),
    owed: months.filter(
      (m) => m.installment === "due" || m.installment === "overdue"
    ),
    daysToEnd: daysBetween(today, closes(durationMonths)),
  }
}

/** Long waits read better in months: days up to 60, whole months after. */
export function waitUnit(days: number): { unit: "day" | "month"; n: number } {
  return days <= 60
    ? { unit: "day", n: days }
    : { unit: "month", n: Math.round(days / 30.44) }
}

/** Colors on the wheel: payout months first, then installments by state. */
export type WheelColor = "toReceive" | "received" | InstallmentState

/** How many months show each color; only colors present. */
export function wheelKey(
  months: WheelMonth[]
): Array<{ color: WheelColor; count: number }> {
  const colors: Array<[WheelColor, (m: WheelMonth) => boolean]> = [
    ["toReceive", (m) => m.turn !== null && !m.turn.received],
    ["received", (m) => m.turn?.received === true],
    ...(
      ["paid", "deducted", "due", "overdue", "review", "upcoming"] as const
    ).map((state): [WheelColor, (m: WheelMonth) => boolean] => [
      state,
      (m) => m.installment === state,
    ]),
  ]
  return colors
    .map(([color, matches]) => ({
      color,
      count: months.filter(matches).length,
    }))
    .filter((entry) => entry.count > 0)
}

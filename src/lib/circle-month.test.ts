import { describe, expect, test } from "bun:test"

import { circleMonth, focusMonth, monthSummary } from "@/lib/circle-month"
import {
  collectionAt,
  monthStates,
  paidByMonth,
  withPendingPayments,
} from "@/server/domain"
import type { CircleMember, CircleShare } from "@/server/manager/circles"

// 100 a month for 3 months, one payout of 300 a month; month 1 = 2027-01.
const START = "2027-01"
const MONTHS = 3
const FEB = new Date("2027-02-02T09:00:00Z")

function member(
  name: string,
  opts: { paid?: number[]; pending?: number[]; turn?: number; now?: Date } = {}
): CircleMember {
  const { paid = [], pending = [], turn, now = FEB } = opts
  const allocations = paid.map((month) => ({ month, amount: 100 }))
  const deductions =
    turn !== undefined && !paid.includes(turn)
      ? [{ month: turn, amount: 100 }]
      : []
  return {
    membershipId: name,
    userId: name,
    name,
    phone: null,
    status: "approved",
    shareCount: 1,
    monthlyDue: 100,
    paid: paidByMonth(allocations, MONTHS),
    deducted: paidByMonth(deductions, MONTHS),
    states: monthStates({
      monthlyDue: 100,
      durationMonths: MONTHS,
      collection: collectionAt(START, now),
      allocations,
      deductions,
    }),
    projectedPaid: paidByMonth(
      withPendingPayments({
        allocations,
        pendingAmounts: pending,
        monthlyDue: 100,
        durationMonths: MONTHS,
      }),
      MONTHS
    ),
    pendingPayments: pending.length,
    remindedToday: false,
  }
}

const share = (
  membershipId: string,
  payoutMonth: number,
  sent = false
): CircleShare => ({
  id: `${membershipId}-${payoutMonth}`,
  membershipId,
  memberName: membershipId,
  bankAccount: null,
  membershipStatus: "approved",
  payoutMonth,
  netAmount: 200,
  deduction: sent ? 0 : 100,
  contributionPaid: false,
  needsReview: false,
  payout: sent
    ? {
        amount: 200,
        deducted: 100,
        sentAt: new Date(0),
        proofPath: null,
        note: null,
      }
    : null,
})

const detail = (
  members: CircleMember[],
  shares: CircleShare[],
  now = FEB
): Parameters<typeof circleMonth>[0] => ({
  circle: {
    id: "c",
    name: "c",
    status: "active",
    baseAmount: 100,
    durationMonths: MONTHS,
    startMonth: START,
    slotsPerMonth: 1,
    capacity: 3,
    maxSlotsPerPerson: null,
    registrationOpen: false,
    inviteCode: "x",
  },
  currentMonth: collectionAt(START, now).month,
  members,
  shares,
})

const standings = (view: ReturnType<typeof circleMonth>) =>
  view.members.map((m) => [m.member.name, m.standing, m.amount])

describe("circleMonth", () => {
  const running = detail(
    [
      member("ann", { turn: 1 }),
      member("bob", { paid: [1], turn: 2 }),
      member("cat", { turn: 3 }),
    ],
    [share("ann", 1, true), share("bob", 2), share("cat", 3)]
  )

  test("the focus month carries older debts", () => {
    const view = circleMonth(running, 2)
    expect(view.phase).toBe("focus")
    expect(standings(view)).toEqual([
      ["cat", "late", 200],
      ["ann", "due", 100],
      ["bob", "turn", 100],
    ])
    expect(view.owed).toBe(300)
    expect(view.expected).toBe(200)
    expect(view.receivers.map((r) => [r.name, r.amount, r.funded])).toEqual([
      ["bob", 200, false],
    ])
  })

  test("a past month shows only its own debts", () => {
    const view = circleMonth(running, 1)
    expect(view.phase).toBe("past")
    expect(standings(view)).toEqual([
      ["cat", "late", 100],
      ["bob", "paid", 100],
      ["ann", "turn", 100],
    ])
    expect(view.collected).toBe(100)
    expect(view.owed).toBe(100)
  })

  test("a future month is not due yet, and knows who receives", () => {
    const view = circleMonth(running, 3)
    expect(view.phase).toBe("future")
    expect(standings(view)).toEqual([
      ["cat", "turn", 100],
      ["ann", "upcoming", 100],
      ["bob", "upcoming", 100],
    ])
    expect(view.owed).toBe(0)
  })

  test("a payment under review shows what it covers", () => {
    const view = circleMonth(
      detail([member("ann", { paid: [1], pending: [100] })], []),
      2
    )
    expect(standings(view)).toEqual([["ann", "review", 100]])
  })

  test("an unsent earlier payout stays in the focus month", () => {
    const view = circleMonth(
      detail(
        [
          member("ann", { turn: 1 }),
          member("bob", { paid: [1], turn: 2 }),
          member("cat", { paid: [1, 2], turn: 3 }),
        ],
        [share("ann", 1), share("bob", 2), share("cat", 3)]
      ),
      2
    )
    // 300 in hand: enough for January's 200, not for both.
    expect(view.receivers.map((r) => [r.name, r.month, r.funded])).toEqual([
      ["ann", 1, true],
      ["bob", 2, false],
    ])
  })
})

describe("focusMonth", () => {
  test("stays inside the circle", () => {
    const at = (iso: string) => focusMonth(detail([], [], new Date(iso)))
    expect(at("2026-06-01T00:00:00Z")).toBe(1)
    expect(at("2027-02-02T00:00:00Z")).toBe(2)
    expect(at("2028-01-01T00:00:00Z")).toBe(MONTHS)
  })
})

describe("monthSummary", () => {
  const paid = detail(
    [
      member("ann", { paid: [2], turn: 1 }),
      member("bob", { paid: [1], turn: 2 }),
      member("cat", { paid: [1, 2], turn: 3 }),
    ],
    [share("ann", 1, true), share("bob", 2), share("cat", 3)]
  )

  test("payouts wait until everyone paid", () => {
    const collecting = monthSummary({
      ...paid,
      stage: "collecting",
      daysLeft: 3,
    })
    expect(collecting.toSend).toEqual({ people: 0, amount: 0 })
    const paying = monthSummary({ ...paid, stage: "paying", daysLeft: 3 })
    expect(paying.toSend).toEqual({ people: 1, amount: 200 })
    expect(paying.owingMembers).toBe(0)
  })
})

import { describe, expect, test } from "bun:test"

import { circleOverview, standingTotals } from "@/lib/circle-overview"
import {
  collectionAt,
  monthStates,
  paidByMonth,
  withPendingPayments,
} from "@/server/domain"
import type { CircleMember, CircleShare } from "@/server/manager/circles"

// 100 a month for 3 months, two payouts a month of 300; month 1 = 2027-01.
const START = "2027-01"
const MONTHS = 3

function member(
  name: string,
  now: Date,
  opts: {
    shares?: number
    paid?: number[]
    pending?: number[]
    deducted?: number[]
  } = {}
): CircleMember {
  const { shares = 1, paid = [], pending = [], deducted = [] } = opts
  const monthlyDue = shares * 100
  const deductions = deducted.map((month) => ({ month, amount: monthlyDue }))
  const allocations = paid.map((month) => ({ month, amount: monthlyDue }))
  return {
    membershipId: name,
    userId: name,
    name,
    phone: null,
    status: "approved",
    shareCount: shares,
    monthlyDue,
    paid: paidByMonth(allocations, MONTHS),
    deducted: paidByMonth(deductions, MONTHS),
    states: monthStates({
      monthlyDue,
      durationMonths: MONTHS,
      collection: collectionAt(START, now),
      allocations,
      deductions,
    }),
    projectedPaid: paidByMonth(
      withPendingPayments({
        allocations,
        pendingAmounts: pending,
        monthlyDue,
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
  sent = false,
  deduction = 0
): CircleShare => ({
  id: `${membershipId}-${payoutMonth}`,
  membershipId,
  memberName: membershipId,
  bankAccount: null,
  membershipStatus: "approved",
  payoutMonth,
  netAmount: 300 - deduction,
  deduction,
  contributionPaid: false,
  needsReview: false,
  payout: sent
    ? {
        amount: 300,
        deducted: 0,
        sentAt: new Date(0),
        proofPath: null,
        note: null,
      }
    : null,
})

const run = (now: Date, members: CircleMember[], shares: CircleShare[] = []) =>
  circleOverview({
    circle: {
      id: "c",
      name: "c",
      status: "active",
      baseAmount: 100,
      durationMonths: MONTHS,
      startMonth: START,
      slotsPerMonth: 2,
      capacity: 6,
      maxSlotsPerPerson: null,
      registrationOpen: false,
      inviteCode: "x",
    },
    currentMonth: collectionAt(START, now).month,
    members,
    shares,
  })

const jan = new Date("2026-12-31T12:00:00+03:00")
const feb = new Date("2027-01-28T12:00:00+03:00")

describe("circleOverview", () => {
  test("first month: who paid, what is missing, what is in hand", () => {
    const o = run(
      jan,
      [
        member("a", jan, { paid: [1] }),
        member("b", jan),
        member("c", jan, { shares: 3 }),
      ],
      [share("a", 1), share("b", 1)]
    )
    expect(o).toMatchObject({
      month: 1,
      balance: 100,
      collected: 100,
      owed: 400,
      toPayOut: 600,
      payoutsCovered: 0,
    })
    expect(o.members.map((m) => [m.member.name, m.standing])).toEqual([
      ["c", "due"],
      ["b", "due"],
      ["a", "paid"],
    ])
    expect(o.payouts.map((p) => p.funded)).toEqual([1 / 3, 0])
  })

  test("late members come first and owe every open month", () => {
    const o = run(feb, [
      member("due", feb, { shares: 5, paid: [1] }),
      member("late", feb),
    ])
    expect(o.members[0]).toMatchObject({
      standing: "late",
      owed: 200,
      lateSince: 1,
    })
    expect(o.owed).toBe(700)
  })

  test("a payment waiting for review is not chased nor counted as money", () => {
    const o = run(jan, [member("a", jan, { pending: [100] })])
    expect(o.members[0]).toMatchObject({ standing: "review", owed: 0 })
    expect(o.balance).toBe(0)
  })

  test("a receiver whose payment is deducted owes nothing and gets the rest", () => {
    const o = run(
      jan,
      [member("a", jan, { deducted: [1] }), member("b", jan)],
      [share("a", 1, false, 100)]
    )
    expect(o.members.map((m) => [m.standing, m.owed, m.receives])).toEqual([
      ["due", 100, 0],
      ["turn", 0, 200],
    ])
    expect(o).toMatchObject({ owed: 100, toPayOut: 200 })
  })

  test("a pending payment covers the late month first", () => {
    const o = run(feb, [member("a", feb, { pending: [100] })])
    expect(o.members[0]).toMatchObject({
      standing: "due",
      owed: 100,
      lateSince: null,
    })
  })

  test("sent payouts leave the balance and count as covered", () => {
    const o = run(
      jan,
      [member("a", jan, { shares: 6, paid: [1] })],
      [share("a", 1), share("b", 1, true)]
    )
    expect(o).toMatchObject({ balance: 300, toPayOut: 300, payoutsCovered: 2 })
    expect(o.payouts[0].share.membershipId).toBe("b")
  })

  test("paying ahead counts in the balance, not in this month", () => {
    const o = run(jan, [member("a", jan, { paid: [1, 2] })])
    expect(o).toMatchObject({ balance: 200, collected: 100, owed: 0 })
  })

  test("before the first window and after the last month", () => {
    const early = new Date("2026-12-01T12:00:00+03:00")
    expect(run(early, [member("a", early)])).toMatchObject({
      month: 1,
      owed: 0,
      members: [{ standing: "upcoming" }],
    })
    const after = new Date("2027-05-01T12:00:00+03:00")
    expect(run(after, [member("a", after, { paid: [1] })])).toMatchObject({
      month: 3,
      owed: 200,
      members: [{ standing: "late", lateSince: 2 }],
    })
  })
})

test("standingTotals: members and money per color, only those present", () => {
  const totals = standingTotals(
    run(feb, [
      member("paid", feb, { shares: 2, paid: [1, 2] }),
      member("due", feb, { shares: 3, paid: [1] }),
      member("late", feb),
      member("review", feb, { paid: [1], pending: [100] }),
    ])
  )
  expect(totals).toEqual([
    { standing: "paid", members: 1, amount: 200 },
    { standing: "due", members: 1, amount: 300 },
    { standing: "late", members: 1, amount: 200 },
    { standing: "review", members: 1, amount: 100 },
  ])
})

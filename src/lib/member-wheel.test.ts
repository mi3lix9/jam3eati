import { describe, expect, test } from "bun:test"

import { memberWheel, waitUnit, wheelKey } from "@/lib/member-wheel"
import {
  calendarMonth,
  collectionAt,
  monthStates,
  paidByMonth,
  riyadhDay,
} from "@/server/domain"
import type { MemberCircle } from "@/server/member/circles"

// Three shares of 500 over 12 months from 2027-01: two paid out in January,
// one in March.
function circle(
  iso: string,
  opts: { paid?: number; pending?: number; sent?: number[] } = {}
): MemberCircle {
  const { paid = 0, pending = 0, sent = [] } = opts
  const now = new Date(`${iso}T12:00:00+03:00`)
  const collection = collectionAt("2027-01", now)
  const allocations = Array.from({ length: paid }, (_, i) => ({
    month: i + 1,
    amount: 1500,
  }))
  const amounts = paidByMonth(allocations, 12)
  return {
    membershipId: "m",
    membershipStatus: "approved",
    reviewNote: null,
    circleName: "c",
    circleStatus: "active",
    registrationOpen: false,
    baseAmount: 500,
    durationMonths: 12,
    startMonth: "2027-01",
    slotsPerMonth: 4,
    shareCount: 3,
    monthlyDue: 1500,
    today: riyadhDay(now),
    currentMonth: collection.month,
    collectionOpen: collection.open,
    months: monthStates({
      monthlyDue: 1500,
      durationMonths: 12,
      collection,
      allocations,
    }).map((state, i) => ({
      month: i + 1,
      calendarMonth: calendarMonth("2027-01", i + 1),
      state,
      paid: amounts[i],
    })),
    overdueCount: 0,
    pendingCount: pending > 0 ? 1 : 0,
    payableMonths: 12 - paid - pending,
    payouts: [1, 1, 3].map((month, i) => ({
      shareId: String(i),
      month,
      calendarMonth: calendarMonth("2027-01", month),
      amount: 6000,
      deducted: 0,
      sentAt: sent.includes(i) ? new Date(0) : null,
      proofPath: null,
    })),
  }
}

describe("memberWheel", () => {
  test("counts down to the window closing in the next payout month", () => {
    const w = memberWheel(circle("2026-12-31", { paid: 1 }))
    expect(w.next).toEqual({
      month: 1,
      amount: 12000,
      expected: "2027-01-05",
      days: 5,
    })
    expect(w).toMatchObject({
      paid: 1500,
      toPay: 18000,
      received: 0,
      toReceive: 18000,
      owed: [],
      daysToEnd: 339,
    })
    expect(w.months[0].turn).toEqual({
      shares: 2,
      amount: 12000,
      received: false,
    })
  })

  test("a half transferred month stays next, for the rest of its amount", () => {
    const w = memberWheel(circle("2027-01-10", { paid: 1, sent: [0] }))
    expect(w.next).toMatchObject({ month: 1, amount: 6000, days: -5 })
    expect(w.received).toBe(6000)
  })

  test("moves on to the next turn, then to none", () => {
    expect(
      memberWheel(circle("2027-02-10", { paid: 2, sent: [0, 1] })).next
    ).toMatchObject({ month: 3, days: 23 })
    const done = memberWheel(circle("2027-08-28", { paid: 8, sent: [0, 1, 2] }))
    expect(done.next).toBeNull()
    expect(done.allReceived).toBe(true)
    expect(done.owed.map((m) => [m.month, m.installment])).toEqual([[9, "due"]])
  })

  test("submitted payments show as under review, earliest month first", () => {
    const w = memberWheel(circle("2027-01-28", { pending: 1 }))
    expect(w.months.slice(0, 3).map((m) => m.installment)).toEqual([
      "review",
      "due",
      "upcoming",
    ])
    expect(w.owed.map((m) => m.month)).toEqual([2])
  })
})

test("waitUnit switches from days to months", () => {
  expect(waitUnit(23)).toEqual({ unit: "day", n: 23 })
  expect(waitUnit(60)).toEqual({ unit: "day", n: 60 })
  expect(waitUnit(99)).toEqual({ unit: "month", n: 3 })
  expect(waitUnit(339)).toEqual({ unit: "month", n: 11 })
})

test("wheelKey lists the colors on the wheel, payout months first", () => {
  const { months } = memberWheel(
    circle("2027-01-28", { paid: 1, sent: [0, 1] })
  )
  expect(wheelKey(months)).toEqual([
    { color: "toReceive", count: 1 },
    { color: "received", count: 1 },
    { color: "paid", count: 1 },
    { color: "due", count: 1 },
    { color: "upcoming", count: 10 },
  ])
})

test("a deducted month is neither owed, to pay, nor under review", () => {
  const base = circle("2027-01-10", { pending: 1 })
  const w = memberWheel({
    ...base,
    // January's payment was kept back from its first, sent payout.
    months: base.months.map((m) =>
      m.month === 1 ? { ...m, state: "deducted" } : m
    ),
    payouts: base.payouts.map((p, i) =>
      i === 0 ? { ...p, amount: 4500, deducted: 1500, sentAt: new Date(0) } : p
    ),
    payableMonths: 10,
  })
  expect(w.months.slice(0, 3).map((m) => m.installment)).toEqual([
    "deducted",
    "review",
    "upcoming",
  ])
  expect(w).toMatchObject({ owed: [], toPay: 16500 })
})

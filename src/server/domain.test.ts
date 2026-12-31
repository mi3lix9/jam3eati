import { describe, expect, test } from "bun:test"

import {
  normalizeIban,
  DomainError,
  assertCanAssign,
  assertCanReserve,
  assertCanSwap,
  assertCircleChangeFits,
  assertScheduleComplete,
  assertWithinSlotLimit,
  circleCalculator,
  collectionAt,
  collectionWindow,
  circleStage,
  monthStates,
  plannedDeductions,
  recordedDeductions,
  normalizeSaudiPhone,
  planSlotChanges,
  slotAvailability,
} from "./domain"

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn()
  } catch (e) {
    return e instanceof DomainError ? e.code : `other:${String(e)}`
  }
  return undefined
}

describe("circleCalculator", () => {
  test("computes the live numbers", () => {
    expect(
      circleCalculator({
        baseAmount: 500,
        durationMonths: 10,
        slotsPerMonth: 2,
        startMonth: "2026-11",
      })
    ).toEqual({
      payoutPerSlot: 5000,
      totalSlots: 20,
      monthlyCollection: 10000,
      monthlyPayoutPot: 10000,
      endMonth: "2027-08",
    })
  })

  test("end month of a one-month circle is the start month", () => {
    const c = circleCalculator({
      baseAmount: 100,
      durationMonths: 1,
      slotsPerMonth: 1,
      startMonth: "2026-12",
    })
    expect(c.endMonth).toBe("2026-12")
  })

  test("rejects bad input", () => {
    const ok = {
      baseAmount: 500,
      durationMonths: 10,
      slotsPerMonth: 2,
      startMonth: "2026-11",
    }
    expect(codeOf(() => circleCalculator({ ...ok, baseAmount: 0 }))).toBe(
      "invalid_input"
    )
    expect(codeOf(() => circleCalculator({ ...ok, durationMonths: 1.5 }))).toBe(
      "invalid_input"
    )
    expect(codeOf(() => circleCalculator({ ...ok, slotsPerMonth: -1 }))).toBe(
      "invalid_input"
    )
    expect(
      codeOf(() => circleCalculator({ ...ok, startMonth: "2026-13" }))
    ).toBe("invalid_input")
    expect(codeOf(() => circleCalculator({ ...ok, startMonth: "26-1" }))).toBe(
      "invalid_input"
    )
  })
})

describe("slotAvailability", () => {
  test("counts held slots per month and ignores unassigned shares", () => {
    const a = slotAvailability({
      startMonth: "2026-11",
      durationMonths: 3,
      slotsPerMonth: 2,
      heldMonths: [1, 1, 3, null],
    })
    expect(a).toEqual([
      { month: 1, calendarMonth: "2026-11", taken: 2, free: 0 },
      { month: 2, calendarMonth: "2026-12", taken: 0, free: 2 },
      { month: 3, calendarMonth: "2027-01", taken: 1, free: 1 },
    ])
  })
})

describe("assertCanReserve", () => {
  test("allows repeats within free capacity", () => {
    expect(() => assertCanReserve([2, 2], [1, 1], 3, 2)).not.toThrow()
  })
  test("counts repeats against capacity", () => {
    expect(codeOf(() => assertCanReserve([2, 2, 2], [], 3, 2))).toBe(
      "slot_full"
    )
  })
  test("full month", () => {
    expect(codeOf(() => assertCanReserve([1], [1, 1], 3, 2))).toBe("slot_full")
  })
  test("out of range and empty", () => {
    expect(codeOf(() => assertCanReserve([4], [], 3, 2))).toBe(
      "month_out_of_range"
    )
    expect(codeOf(() => assertCanReserve([0], [], 3, 2))).toBe(
      "month_out_of_range"
    )
    expect(codeOf(() => assertCanReserve([], [], 3, 2))).toBe("no_shares")
  })
})

describe("assertWithinSlotLimit", () => {
  test("null means unlimited", () => {
    expect(() => assertWithinSlotLimit(50, 50, null)).not.toThrow()
  })
  test("enforces the maximum", () => {
    expect(() => assertWithinSlotLimit(2, 1, 3)).not.toThrow()
    expect(codeOf(() => assertWithinSlotLimit(3, 1, 3))).toBe("too_many_slots")
  })
})

describe("assertCanAssign", () => {
  test("uses slotsPerMonth, not total shares", () => {
    expect(() => assertCanAssign(1, [1], 3, 2)).not.toThrow()
    expect(codeOf(() => assertCanAssign(1, [1, 1], 3, 2))).toBe("month_full")
    expect(codeOf(() => assertCanAssign(4, [], 3, 2))).toBe(
      "month_out_of_range"
    )
  })
})

describe("assertCircleChangeFits", () => {
  test("accepts a compatible change", () => {
    expect(() => assertCircleChangeFits([1, 1, 3], 3, 2)).not.toThrow()
  })
  test("rejects fewer slots than a month holds", () => {
    expect(codeOf(() => assertCircleChangeFits([1, 1, 3], 3, 1))).toBe(
      "change_conflicts_shares"
    )
  })
  test("rejects a duration shorter than an assigned month", () => {
    expect(codeOf(() => assertCircleChangeFits([1, 3], 2, 2))).toBe(
      "change_conflicts_shares"
    )
  })
  test("unassigned shares never conflict", () => {
    expect(() => assertCircleChangeFits([null, null, null], 2, 1)).not.toThrow()
  })
})

describe("assertScheduleComplete", () => {
  test("accepts a full schedule", () => {
    expect(() => assertScheduleComplete([1, 1, 2, 2], 2, 2)).not.toThrow()
  })
  test("empty, unassigned, unfilled, overfull", () => {
    expect(codeOf(() => assertScheduleComplete([], 2, 2))).toBe("no_shares")
    expect(codeOf(() => assertScheduleComplete([1, 1, 2, null], 2, 2))).toBe(
      "unassigned_shares"
    )
    expect(codeOf(() => assertScheduleComplete([1, 1, 2], 2, 2))).toBe(
      "slots_unfilled"
    )
    expect(codeOf(() => assertScheduleComplete([1, 1, 1, 2], 2, 2))).toBe(
      "month_full"
    )
  })
})

describe("normalizeSaudiPhone", () => {
  const canonical = "0512345678"
  test.each([
    "0512345678",
    "512345678",
    "+966512345678",
    "966512345678",
    "00966512345678",
    "+966 51 234 5678",
    "051-234-5678",
    "٠٥١٢٣٤٥٦٧٨",
    "+٩٦٦٥١٢٣٤٥٦٧٨",
    "  0512345678 ",
  ])("normalizes %s", (input) => {
    expect(normalizeSaudiPhone(input)).toBe(canonical)
  })

  test.each([
    "",
    "abc",
    "0412345678",
    "051234567",
    "05123456789",
    "+971512345678",
    "9665123456789",
    "0512 345 67x",
  ])("rejects %s", (input) => {
    expect(codeOf(() => normalizeSaudiPhone(input))).toBe("invalid_phone")
  })
})

describe("collectionAt", () => {
  // Circle starts January 2027: month 1 = Jan, month 2 = Feb.
  const at = (iso: string) => collectionAt("2027-01", new Date(iso))

  test.each([
    ["2026-12-26T12:00:00+03:00", 0, false],
    ["2026-12-27T00:00:00+03:00", 1, true],
    ["2027-01-05T23:59:00+03:00", 1, true],
    ["2027-01-06T00:00:00+03:00", 1, false],
    ["2027-01-26T23:59:00+03:00", 1, false],
    ["2027-01-27T00:00:00+03:00", 2, true],
    ["2027-02-03T10:00:00+03:00", 2, true],
  ])("%s → month %i, open %p", (iso, month, open) => {
    expect(at(iso)).toEqual({ month, open })
  })

  test("uses the Riyadh calendar, not the server's", () => {
    // 21:00 UTC on 26 Dec is already 27 Dec in Riyadh.
    expect(at("2026-12-26T21:00:00Z")).toEqual({ month: 1, open: true })
    expect(at("2026-12-26T20:59:00Z")).toEqual({ month: 0, open: false })
  })

  test("rolls over the year", () => {
    expect(
      collectionAt("2026-11", new Date("2026-12-28T12:00:00+03:00"))
    ).toEqual({ month: 3, open: true })
  })
})

describe("collectionWindow", () => {
  test("opens on the 27th of the month before and closes on the 5th", () => {
    expect(collectionWindow("2027-01")).toEqual({
      opens: "2026-12-27",
      closes: "2027-01-05",
    })
    expect(collectionWindow("2027-03")).toEqual({
      opens: "2027-02-27",
      closes: "2027-03-05",
    })
  })
})

describe("monthStates", () => {
  const states = (month: number, open: boolean, paidMonths: number[] = []) =>
    monthStates({
      monthlyDue: 500,
      durationMonths: 4,
      collection: { month, open },
      allocations: paidMonths.map((m) => ({ month: m, amount: 500 })),
    })

  test("the month being collected is due while its window is open", () => {
    expect(states(2, true, [1])).toEqual([
      "paid",
      "due",
      "upcoming",
      "upcoming",
    ])
  })

  test("it turns overdue once the window closes on the 5th", () => {
    expect(states(2, false, [1])).toEqual([
      "paid",
      "overdue",
      "upcoming",
      "upcoming",
    ])
  })

  test("paid months stay paid, earlier unpaid months are overdue", () => {
    expect(states(3, true, [2])).toEqual(["overdue", "paid", "due", "upcoming"])
  })

  test("before the first window everything is upcoming", () => {
    expect(states(0, false)).toEqual([
      "upcoming",
      "upcoming",
      "upcoming",
      "upcoming",
    ])
  })
})

describe("planSlotChanges", () => {
  const shares = [
    { id: "a", payoutMonth: 2 },
    { id: "b", payoutMonth: 5 },
    { id: "c", payoutMonth: 5 },
  ]

  test("no change keeps every share", () => {
    expect(planSlotChanges(shares, [2, 5, 5])).toEqual({ drop: [], add: [] })
  })

  test("adding a slot only inserts it", () => {
    expect(planSlotChanges(shares, [2, 5, 5, 7])).toEqual({
      drop: [],
      add: [7],
    })
  })

  test("removing one of two slots in a month drops one share", () => {
    expect(planSlotChanges(shares, [2, 5])).toEqual({ drop: ["c"], add: [] })
  })

  test("moving a slot drops the old month and adds the new", () => {
    expect(planSlotChanges(shares, [3, 5, 5])).toEqual({
      drop: ["a"],
      add: [3],
    })
  })

  test("an empty pick drops everything", () => {
    expect(planSlotChanges(shares, [])).toEqual({
      drop: ["a", "b", "c"],
      add: [],
    })
  })
})

describe("normalizeIban", () => {
  const ok = "SA6936000000001234567890"
  test("accepts a valid Saudi IBAN as typed", () => {
    expect(normalizeIban(ok)).toBe(ok)
    expect(normalizeIban("sa69 3600 0000 0012 3456 7890")).toBe(ok)
    expect(normalizeIban("SA69-3600-0000-0012-3456-7890")).toBe(ok)
    expect(normalizeIban("SA٦٩36000000001234567890")).toBe(ok)
  })
  test("rejects a bad checksum, length or country", () => {
    expect(() => normalizeIban("SA6936000000001234567891")).toThrow()
    expect(() => normalizeIban("SA693600000000123456789")).toThrow()
    expect(() => normalizeIban("AE070331234567890123456")).toThrow()
    expect(() => normalizeIban("")).toThrow()
  })
})

describe("deductions on the member's turn", () => {
  const s = (
    id: string,
    payoutMonth: number | null,
    payout: { deducted: number } | null = null
  ) => ({ id, payoutMonth, payout, createdAt: new Date(0) })
  const plan = (
    shares: Array<ReturnType<typeof s>>,
    paidMonths: number[] = []
  ) =>
    plannedDeductions({
      baseAmount: 1000,
      durationMonths: 10,
      allocations: paidMonths.map((month) => ({
        month,
        amount: shares.length * 1000,
      })),
      shares,
    })

  test("one share: its payout month's contribution", () => {
    expect(plan([s("a", 3)])).toEqual([
      { shareId: "a", month: 3, amount: 1000 },
    ])
  })

  test("nothing when that month was transferred; other months don't matter", () => {
    expect(plan([s("a", 3)], [3])).toEqual([])
    expect(plan([s("a", 3)], [1, 2])).toHaveLength(1)
  })

  test("the full contribution of every share, once per month", () => {
    expect(plan([s("a", 3), s("b", 3)])).toEqual([
      { shareId: "a", month: 3, amount: 2000 },
    ])
    expect(plan([s("a", 3), s("b", 5)])).toEqual([
      { shareId: "a", month: 3, amount: 2000 },
      { shareId: "b", month: 5, amount: 2000 },
    ])
  })

  test("not again once kept back from a sent payout", () => {
    const shares = [s("a", 3, { deducted: 2000 }), s("b", 3)]
    expect(plan(shares)).toEqual([])
    expect(recordedDeductions(shares)).toEqual([{ month: 3, amount: 2000 }])
  })

  test("payouts sent in full before this rule are left alone", () => {
    expect(plan([s("a", 3, { deducted: 0 })])).toEqual([])
  })

  test("unassigned shares and payouts too small to cover it: none", () => {
    expect(plan([s("a", null)])).toEqual([])
    const many = Array.from({ length: 11 }, (_, i) => s(`s${i}`, 1))
    expect(plan(many)).toEqual([])
  })

  test("month state is deducted, or paid when transferred", () => {
    const states = (allocations: Array<{ month: number; amount: number }>) =>
      monthStates({
        monthlyDue: 1000,
        durationMonths: 3,
        collection: { month: 2, open: false },
        allocations,
        deductions: [
          { month: 2, amount: 1000 },
          { month: 3, amount: 1000 },
        ],
      })
    expect(states([])).toEqual(["overdue", "deducted", "upcoming"])
    expect(states([{ month: 2, amount: 1000 }])[1]).toBe("paid")
  })
})

describe("circleStage", () => {
  test("collecting while a paying member still owes this month", () => {
    expect(circleStage(["paid", "due", "deducted"], [false])).toBe("collecting")
    expect(circleStage(["paid", "overdue"], [true])).toBe("collecting")
  })

  test("paying once only the receivers are left, whether they paid or not", () => {
    expect(circleStage(["paid", "deducted"], [false, false])).toBe("paying")
    expect(circleStage(["paid", "paid"], [true, false])).toBe("paying")
  })

  test("complete when every payout is sent", () => {
    expect(circleStage(["paid", "deducted"], [true, true])).toBe("complete")
  })

  test("outside the circle's months: collecting", () => {
    expect(circleStage([], [])).toBe("collecting")
  })
})

describe("assertCanSwap", () => {
  const s = (payoutMonth: number | null, paidOut = false) => ({
    payoutMonth,
    paidOut,
  })
  const code = (fn: () => void) => {
    try {
      fn()
      return "ok"
    } catch (error) {
      return (error as Error).message
    }
  }

  test("allows two open months, the current one included", () => {
    expect(code(() => assertCanSwap([s(3), s(5)], 3))).toBe("ok")
    expect(code(() => assertCanSwap([s(1), s(2)], null))).toBe("ok")
  })

  test("refuses passed months, sent payouts and shares that cannot trade", () => {
    expect(code(() => assertCanSwap([s(2), s(5)], 3))).toBe("month_passed")
    expect(code(() => assertCanSwap([s(5), s(2)], 3))).toBe("month_passed")
    expect(code(() => assertCanSwap([s(3, true), s(5)], 3))).toBe(
      "share_paid_out"
    )
    expect(code(() => assertCanSwap([s(4), s(4)], 3))).toBe("invalid_input")
    expect(code(() => assertCanSwap([s(null), s(4)], 3))).toBe(
      "unassigned_shares"
    )
  })
})

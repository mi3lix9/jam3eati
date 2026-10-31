import { describe, expect, test } from "bun:test"

import {
  DomainError,
  assertCanAssign,
  assertCanReserve,
  assertCircleChangeFits,
  assertScheduleComplete,
  assertWithinSlotLimit,
  circleCalculator,
  normalizeSaudiPhone,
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

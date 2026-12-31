import { describe, expect, test } from "bun:test"

import {
  dueReminders,
  ibanReminders,
  inSendingHours,
  manualReminder,
  msToNextTick,
  reminderDay,
} from "./reminders"

// Circle starts 2026-03: month 1 is collected 27 Feb → 5 Mar. Times are Riyadh noon.
const at = (iso: string) => new Date(`${iso}T12:00:00+03:00`)
const base = {
  startMonth: "2026-03",
  durationMonths: 6,
  monthlyDue: 500,
  allocations: [] as Array<{ month: number; amount: number }>,
  turnMonths: [] as number[],
  pendingAmounts: [] as number[],
}
const run = (iso: string, over: Partial<typeof base> = {}) =>
  dueReminders({ ...base, ...over, now: at(iso) })

describe("dueReminders", () => {
  test("nothing on the 26th (window not open yet) except the previous overdue", () => {
    // 26 Feb: collection month is 0 (before the first window)
    expect(run("2026-02-26")).toEqual([])
    // 26 Apr: month 2 window (27 Mar–5 Apr) closed -> overdue for month 2
    expect(run("2026-04-26")).toEqual([{ kind: "overdue", month: 2 }])
  })

  test("window opens on the 27th", () => {
    expect(run("2026-02-27")).toEqual([{ kind: "window_open", month: 1 }])
    expect(run("2026-03-01")).toEqual([{ kind: "window_open", month: 1 }])
    expect(run("2026-03-02")).toEqual([{ kind: "window_open", month: 1 }])
  })

  test("closing soon from the 3rd through the 5th", () => {
    for (const d of ["2026-03-03", "2026-03-04", "2026-03-05"]) {
      expect(run(d)).toEqual([{ kind: "window_closing", month: 1 }])
    }
  })

  test("overdue from the 6th", () => {
    expect(run("2026-03-06")).toEqual([{ kind: "overdue", month: 1 }])
  })

  test("fully paid month: no reminders", () => {
    const allocations = [{ month: 1, amount: 500 }]
    for (const d of ["2026-02-27", "2026-03-04", "2026-03-06"]) {
      expect(run(d, { allocations })).toEqual([])
    }
  })

  test("partially paid month still reminds", () => {
    expect(
      run("2026-03-04", { allocations: [{ month: 1, amount: 200 }] })
    ).toEqual([{ kind: "window_closing", month: 1 }])
  })

  test("pending payment covering the month suppresses reminders", () => {
    expect(run("2026-03-04", { pendingAmounts: [500] })).toEqual([])
    expect(run("2026-03-06", { pendingAmounts: [500] })).toEqual([])
  })

  test("pending payment is applied to the earliest unpaid month first", () => {
    // Month 1 paid; pending 500 covers month 2, so month 2's window is quiet.
    expect(
      run("2026-03-28", {
        allocations: [{ month: 1, amount: 500 }],
        pendingAmounts: [500],
      })
    ).toEqual([])
    // Pending 500 goes to unpaid month 1, leaving month 2 unpaid.
    expect(run("2026-03-28", { pendingAmounts: [500] })).toEqual([
      { kind: "window_open", month: 2 },
    ])
  })

  test("on their turn: only the turn message, never a payment reminder", () => {
    for (const d of ["2026-02-27", "2026-03-04", "2026-03-06"]) {
      expect(run(d, { turnMonths: [1] })).toEqual([{ kind: "turn", month: 1 }])
    }
    // Another month's turn changes nothing for month 1.
    expect(run("2026-03-04", { turnMonths: [2] })).toEqual([
      { kind: "window_closing", month: 1 },
    ])
  })

  test("on their turn with the payment sent: nothing", () => {
    expect(
      run("2026-03-04", { turnMonths: [1], pendingAmounts: [500] })
    ).toEqual([])
  })

  test("outside the circle's months or without shares: nothing", () => {
    expect(run("2026-09-28")).toEqual([]) // month 7 > duration 6
    expect(run("2026-03-04", { monthlyDue: 0 })).toEqual([])
  })
})

describe("manualReminder", () => {
  const manual = (iso: string, over: Partial<typeof base> = {}) =>
    manualReminder({ ...base, ...over, now: at(iso) })

  test("matches the daily reminder while the circle runs", () => {
    expect(manual("2026-03-04")).toEqual({ kind: "window_closing", month: 1 })
    expect(manual("2026-02-20")).toBeNull()
    expect(manual("2026-03-04", { pendingAmounts: [500] })).toBeNull()
  })

  test("never on the member's turn, nor for a turn still to be paid out", () => {
    expect(manual("2026-03-04", { turnMonths: [1] })).toBeNull()
    const allocations = [1, 2, 3, 4, 5].map((month) => ({ month, amount: 500 }))
    expect(manual("2026-10-10", { allocations, turnMonths: [6] })).toBeNull()
  })

  test("after the last month: overdue for the earliest unpaid one", () => {
    const allocations = [1, 2, 3, 4].map((month) => ({ month, amount: 500 }))
    expect(manual("2026-10-10", { allocations })).toEqual({
      kind: "overdue",
      month: 5,
    })
    expect(
      manual("2026-10-10", { allocations, pendingAmounts: [1000] })
    ).toBeNull()
  })
})

describe("ibanReminders", () => {
  const iban = (
    iso: string,
    over: { payoutMonths?: Array<number | null>; hasIban?: boolean } = {}
  ) =>
    ibanReminders({
      now: at(iso),
      startMonth: "2026-03",
      durationMonths: 6,
      payoutMonths: [2],
      hasIban: false,
      ...over,
    })

  test("asks from the 27th before the payout month, through that month", () => {
    expect(iban("2026-03-26")).toEqual([]) // still collecting month 1
    expect(iban("2026-03-27")).toEqual([{ kind: "iban_missing", month: 2 }])
    expect(iban("2026-04-20")).toEqual([{ kind: "iban_missing", month: 2 }])
    expect(iban("2026-04-27")).toEqual([]) // month 3
  })

  test("nothing with an IBAN, an unassigned share, or outside the circle", () => {
    expect(iban("2026-03-28", { hasIban: true })).toEqual([])
    expect(iban("2026-03-28", { payoutMonths: [null] })).toEqual([])
    expect(iban("2026-09-28", { payoutMonths: [7] })).toEqual([])
  })
})

describe("daily schedule", () => {
  const riyadh = (iso: string) => new Date(`${iso}+03:00`)

  test("sends from 10:00 until 14:00 Riyadh only", () => {
    expect(inSendingHours(riyadh("2026-03-01T00:05:00"))).toBe(false)
    expect(inSendingHours(riyadh("2026-03-01T09:59:59"))).toBe(false)
    expect(inSendingHours(riyadh("2026-03-01T10:00:00"))).toBe(true)
    expect(inSendingHours(riyadh("2026-03-01T13:59:59"))).toBe(true)
    expect(inSendingHours(riyadh("2026-03-01T14:00:00"))).toBe(false)
  })

  test("payment reminders repeat each day, the IBAN request does not", () => {
    const first = riyadh("2026-03-01T10:00:00")
    const later = riyadh("2026-03-01T13:45:00")
    const next = riyadh("2026-03-02T10:00:00")
    expect(reminderDay("window_open", first)).toBe("2026-03-01")
    expect(reminderDay("window_open", later)).toBe("2026-03-01")
    expect(reminderDay("window_open", next)).toBe("2026-03-02")
    expect(reminderDay("iban_missing", first)).toBe("")
    expect(reminderDay("turn", next)).toBe("")
    expect(reminderDay("iban_missing", next)).toBe("")
  })

  test("ticks land on quarter hours", () => {
    expect(msToNextTick(riyadh("2026-03-01T09:52:00"))).toBe(8 * 60_000)
    expect(msToNextTick(riyadh("2026-03-01T10:00:00"))).toBe(15 * 60_000)
  })
})

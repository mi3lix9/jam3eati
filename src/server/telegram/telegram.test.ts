import { describe, expect, test } from "bun:test"
import { deflateSync } from "node:zlib"

import type { MemberCircle } from "@/server/member/circles-core"

import { cb, parseCallback } from "./keyboards"
import { errorText, strings } from "./messages"
import { ExpiringMap } from "./state"
import {
  CHAT_DATA_LIMIT,
  statusChatData,
  statusSummary,
  statusWidgetHtml,
} from "./widgets/status"

const uuid = "123e4567-e89b-12d3-a456-426614174000"

function circle(over: Partial<MemberCircle> = {}): MemberCircle {
  return {
    membershipId: uuid,
    membershipStatus: "approved",
    reviewNote: null,
    circleName: "جمعية الأصدقاء",
    circleStatus: "active",
    registrationOpen: false,
    baseAmount: 500,
    durationMonths: 10,
    startMonth: "2026-01",
    slotsPerMonth: 1,
    shareCount: 2,
    monthlyDue: 1000,
    today: "2026-03-01",
    currentMonth: 3,
    collectionOpen: true,
    months: [],
    overdueCount: 1,
    pendingCount: 0,
    payableMonths: 4,
    payouts: [
      {
        shareId: "s1",
        month: 4,
        calendarMonth: "2026-04",
        amount: 5000,
        deducted: 0,
        sentAt: null,
        proofPath: null,
      },
    ],
    ...over,
  }
}

describe("widgets", () => {
  for (const locale of ["ar", "en"] as const) {
    test(`status widget fits the limits (${locale})`, () => {
      const html = statusWidgetHtml(locale)
      expect(Buffer.byteLength(html)).toBeLessThanOrEqual(32768)
      expect(deflateSync(html, { level: 9 }).length).toBeLessThanOrEqual(4096)
    })
  }

  test("chat_data stays within 1024 bytes even with huge input", () => {
    const payouts = Array.from({ length: 50 }, (_, i) => ({
      shareId: `s${i}`,
      month: i + 1,
      calendarMonth: null,
      amount: 1,
      deducted: 0,
      sentAt: i % 2 ? new Date() : null,
      proofPath: null,
    }))
    const json = statusChatData(
      circle({ circleName: "ج".repeat(500), payouts })
    )
    expect(Buffer.byteLength(json)).toBeLessThanOrEqual(CHAT_DATA_LIMIT)
    expect(JSON.parse(json).i).toBe(uuid)
  })

  test("summary mentions the circle and overdue count", () => {
    const text = statusSummary(circle(), "en")
    expect(text).toContain("جمعية الأصدقاء")
    expect(text).toContain("Overdue: 1")
  })
})

describe("callback data", () => {
  test("round trips and fits 64 bytes", () => {
    const cases: Array<[string, unknown]> = [
      [
        cb.approvePayment(uuid),
        { kind: "payment", action: "approve", id: uuid },
      ],
      [cb.rejectPayment(uuid), { kind: "payment", action: "reject", id: uuid }],
      [
        cb.rejectRegistrationNote(uuid),
        { kind: "registration", action: "reject_note", id: uuid },
      ],
      [cb.payCircle(uuid), { kind: "pay_circle", id: uuid }],
      [cb.payMonths(3), { kind: "pay_months", months: 3 }],
      [cb.payCancel, { kind: "pay_cancel" }],
      [cb.menu("r"), { kind: "menu", action: "r" }],
    ]
    for (const [data, expected] of cases) {
      expect(Buffer.byteLength(data)).toBeLessThanOrEqual(64)
      expect(parseCallback(data)).toEqual(expected as never)
    }
  })

  test("rejects garbage", () => {
    for (const data of [undefined, "", "zz:1", "pn:x", "pn:0", "m:q", "pa:"]) {
      expect(parseCallback(data)).toBeNull()
    }
  })
})

describe("messages", () => {
  test("ar and en expose the same error codes", () => {
    expect(Object.keys(strings("ar").errors).sort()).toEqual(
      Object.keys(strings("en").errors).sort()
    )
  })

  test("maps action errors, falls back to generic", () => {
    expect(errorText("en", new Error("not_pending"))).toBe(
      strings("en").errors.not_pending
    )
    expect(errorText("ar", new Error("???"))).toBe(strings("ar").generic)
    expect(errorText("ar", "x")).toBe(strings("ar").generic)
  })
})

describe("ExpiringMap", () => {
  test("expires entries", async () => {
    const map = new ExpiringMap<number>(5)
    map.set("a", 1)
    expect(map.get("a")).toBe(1)
    await new Promise((r) => setTimeout(r, 15))
    expect(map.get("a")).toBeUndefined()
  })
})

import { describe, expect, test } from "bun:test"

import { renderMessage } from "./messages"
import type { MessageData } from "./messages"

const data: MessageData = {
  circleName: "جمعية 2027",
  memberName: "Ali",
  memberPhone: null,
  amount: 1000,
  months: [],
  monthsCount: null,
  month: "2027-12",
  monthIndex: 12,
  payTo: { iban: "SA6936000000001234567890", bankName: null },
  note: null,
  link: null,
}

describe("payment reminders carry the manager's bank and IBAN", () => {
  test("Arabic monthly message follows the manager's format", () => {
    expect(renderMessage("reminder_window_open", "ar", data)).toBe(
      [
        "بسم الله الرحمن الرحيم",
        "السلام عليكم",
        "",
        "حان وقت تسليم الجمعية للشهر #12 (2027-12) في «جمعية 2027»",
        "المستحق: 1,000 ر.س (حتى يوم 5)",
        "",
        "البنك: بنك دال ثلاثمائة وستون (D360)",
        "رقم حساب الآيبان: SA6936000000001234567890",
      ].join("\n")
    )
  })

  test("no IBAN line (and no blank line) when the manager has none", () => {
    const text = renderMessage("reminder_window_open", "ar", {
      ...data,
      payTo: null,
    })
    expect(text).not.toContain("الآيبان")
    expect(text).not.toContain("البنك")
    expect(text.endsWith("\n")).toBe(false)
  })

  test("closing and overdue reminders include it too", () => {
    for (const type of [
      "reminder_window_closing",
      "reminder_overdue",
    ] as const) {
      expect(renderMessage(type, "en", data)).toContain(
        "Bank: D360 Bank\nIBAN: SA6936000000001234567890"
      )
    }
  })

  test("a typed bank name wins over the detected one", () => {
    const text = renderMessage("reminder_window_open", "ar", {
      ...data,
      payTo: { iban: "SA6936000000001234567890", bankName: "بنكي" },
    })
    expect(text).toContain("البنك: بنكي\nرقم حساب الآيبان: SA69")
  })

  test("no bank line when the IBAN's bank is unknown", () => {
    const text = renderMessage("reminder_window_open", "en", {
      ...data,
      payTo: { iban: "SA0000000000000000000000", bankName: null },
    })
    expect(text).not.toContain("Bank:")
    expect(text).toContain("IBAN: SA00")
  })
})

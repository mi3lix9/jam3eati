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
  payIban: "SA8536036036045404558387",
  note: null,
  link: null,
}

describe("payment reminders carry the manager's IBAN", () => {
  test("Arabic monthly message follows the manager's format", () => {
    expect(renderMessage("reminder_window_open", "ar", data)).toBe(
      [
        "بسم الله الرحمن الرحيم",
        "السلام عليكم",
        "",
        "حان وقت تسليم الجمعية للشهر #12 (2027-12) في «جمعية 2027»",
        "المستحق: 1,000 ر.س (حتى يوم 5)",
        "",
        "رقم حساب الآيبان: SA8536036036045404558387",
      ].join("\n")
    )
  })

  test("no IBAN line (and no blank line) when the manager has none", () => {
    const text = renderMessage("reminder_window_open", "ar", {
      ...data,
      payIban: null,
    })
    expect(text).not.toContain("الآيبان")
    expect(text.endsWith("\n")).toBe(false)
  })

  test("closing and overdue reminders include it too", () => {
    for (const type of [
      "reminder_window_closing",
      "reminder_overdue",
    ] as const) {
      expect(renderMessage(type, "en", data)).toContain(
        "IBAN: SA8536036036045404558387"
      )
    }
  })
})

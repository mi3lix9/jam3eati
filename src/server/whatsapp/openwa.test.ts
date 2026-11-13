import { describe, expect, test } from "bun:test"

import { toWhatsAppChatId } from "./openwa"

describe("toWhatsAppChatId", () => {
  test("converts every accepted Saudi format", () => {
    for (const input of [
      "0512345678",
      "512345678",
      "+966512345678",
      "00966512345678",
      "966512345678",
      "05 1234-5678",
      "٠٥١٢٣٤٥٦٧٨",
    ]) {
      expect(toWhatsAppChatId(input)).toBe("966512345678@c.us")
    }
  })

  test("rejects non-Saudi-mobile numbers", () => {
    expect(() => toWhatsAppChatId("0112345678")).toThrow()
    expect(() => toWhatsAppChatId("admin")).toThrow()
  })
})

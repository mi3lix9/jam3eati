import { describe, expect, test } from "bun:test"

import { bankLabel, detectBank } from "./saudi-banks"

const iban = (code: string) => `SA00${code}${"0".repeat(18)}`

describe("detectBank", () => {
  test("reads the bank code after the check digits", () => {
    expect(detectBank(iban("80"), "ar")).toBe("مصرف الراجحي")
    expect(detectBank(iban("05"), "en")).toBe("Alinma Bank")
  })

  test("null for an unknown code", () => {
    expect(detectBank(iban("00"), "ar")).toBeNull()
  })
})

describe("bankLabel", () => {
  test("typed name first, then the detected bank", () => {
    expect(bankLabel({ iban: iban("80"), bankName: "My bank" }, "en")).toBe(
      "My bank"
    )
    expect(bankLabel({ iban: iban("80"), bankName: null }, "en")).toBe(
      "Al Rajhi Bank"
    )
  })
})

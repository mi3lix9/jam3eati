/**
 * Bank names by the two-digit bank code in a Saudi IBAN (characters 5-6).
 * Pure, so the account form can detect the bank as the IBAN is typed.
 */
export interface BankAccount {
  /** Canonical "SA" + 22 digits. */
  iban: string
  /** Name the user typed; null = detect it from the IBAN. */
  bankName: string | null
}

const BANKS: Partial<Record<string, { ar: string; en: string }>> = {
  "05": { ar: "مصرف الإنماء", en: "Alinma Bank" },
  "10": { ar: "البنك الأهلي السعودي", en: "Saudi National Bank (SNB)" },
  "15": { ar: "بنك البلاد", en: "Bank Albilad" },
  "20": { ar: "بنك الرياض", en: "Riyad Bank" },
  "30": { ar: "البنك العربي الوطني", en: "Arab National Bank (ANB)" },
  "36": { ar: "بنك دال ثلاثمائة وستون (D360)", en: "D360 Bank" },
  // Samba merged into SNB; its IBANs kept their code.
  "40": { ar: "البنك الأهلي السعودي", en: "Saudi National Bank (SNB)" },
  "45": { ar: "البنك السعودي الأول (ساب)", en: "Saudi Awwal Bank (SAB)" },
  // Alawwal merged into SABB, now SAB.
  "50": { ar: "البنك السعودي الأول (ساب)", en: "Saudi Awwal Bank (SAB)" },
  "55": { ar: "البنك السعودي الفرنسي", en: "Banque Saudi Fransi" },
  "60": { ar: "بنك الجزيرة", en: "Bank AlJazira" },
  "65": { ar: "البنك السعودي للاستثمار", en: "Saudi Investment Bank" },
  "78": { ar: "بنك إس تي سي (STC Bank)", en: "STC Bank" },
  "80": { ar: "مصرف الراجحي", en: "Al Rajhi Bank" },
  "90": { ar: "بنك الخليج الدولي", en: "Gulf International Bank (GIB)" },
  "93": { ar: "فيجن بنك (Vision Bank)", en: "Vision Bank" },
  "95": { ar: "بنك الإمارات دبي الوطني", en: "Emirates NBD" },
}

/** Bank a canonical Saudi IBAN belongs to; null when its code is unknown. */
export function detectBank(iban: string, locale: "ar" | "en"): string | null {
  return BANKS[iban.slice(4, 6)]?.[locale] ?? null
}

/** The typed name when there is one, else the detected bank. */
export function bankLabel(
  account: BankAccount,
  locale: "ar" | "en"
): string | null {
  return account.bankName ?? detectBank(account.iban, locale)
}

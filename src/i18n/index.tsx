import { createContext, useCallback, useContext } from "react"
import { createServerFn } from "@tanstack/react-start"
import { getCookie, setCookie } from "@tanstack/react-start/server"
import { z } from "zod"

import { common } from "./common"
import { manager } from "./manager"
import { member } from "./member"
import { publicPage } from "./public"

/**
 * Bilingual UI. Dictionaries are split per area (common / manager / member /
 * public registration page);
 * add keys to the Arabic object first, TypeScript then demands the English one.
 * Use {name} placeholders for variables: t("key", { name: "Sara" }).
 */
export const locales = ["ar", "en"] as const
export type Locale = (typeof locales)[number]

const messages = {
  ar: { ...common.ar, ...manager.ar, ...member.ar, ...publicPage.ar },
  en: { ...common.en, ...manager.en, ...member.en, ...publicPage.en },
}

export type MessageKey = keyof typeof messages.ar
export type Translate = (
  key: MessageKey,
  vars?: Record<string, string | number>
) => string

export function isMessageKey(key: string): key is MessageKey {
  return key in messages.ar
}

const LOCALE_COOKIE = "lang"

export const getLocale = createServerFn({ method: "GET" }).handler(
  (): Locale => (getCookie(LOCALE_COOKIE) === "en" ? "en" : "ar")
)

export const setLocale = createServerFn({ method: "POST" })
  .validator(z.enum(locales))
  .handler(({ data }) => {
    setCookie(LOCALE_COOKIE, data, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    })
  })

const LocaleContext = createContext<Locale>("ar")
export const LocaleProvider = LocaleContext.Provider

export function useLocale(): Locale {
  return useContext(LocaleContext)
}

/** Stable per locale, so it is safe in effect and callback dependency lists. */
export function useT(): Translate {
  const locale = useLocale()
  return useCallback(
    (key, vars) => {
      let text: string = messages[locale][key]
      if (vars) {
        for (const [name, value] of Object.entries(vars)) {
          text = text.replaceAll(`{${name}}`, String(value))
        }
      }
      return text
    },
    [locale]
  )
}

/**
 * Intl locale for formatting. Arabic uses the Gregorian calendar and Latin
 * digits everywhere (as Saudi banking apps do), so amounts, months and phone
 * numbers all read the same way.
 */
function intlLocale(locale: Locale): string {
  return locale === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-US"
}

/** "15,000" with grouping, Latin digits. */
export function useFormatNumber(): (value: number) => string {
  const locale = useLocale()
  const format = new Intl.NumberFormat(intlLocale(locale), {
    maximumFractionDigits: 0,
  })
  return (value) => format.format(value)
}

export type CountUnit = "month" | "slot" | "member" | "day"

/**
 * "12 شهرًا" / "3 حصص" / "حصتان": a number with its noun in the right
 * plural form (Arabic has six; Intl.PluralRules picks the form).
 */
export function useCount(): (unit: CountUnit, n: number) => string {
  const locale = useLocale()
  const t = useT()
  const formatNumber = useFormatNumber()
  const rules = new Intl.PluralRules(locale)
  return (unit, n) => {
    return t(`unit.${unit}.${rules.select(n)}`, { n: formatNumber(n) })
  }
}

/** "1,500 ر.س" / "SAR 1,500". Plain function for places without hooks (route `head`). */
export function formatMoneyIn(locale: Locale, amount: number): string {
  const number = new Intl.NumberFormat(intlLocale(locale), {
    maximumFractionDigits: 0,
  }).format(amount)
  return locale === "ar" ? `${number} ر.س` : `SAR ${number}`
}

export function useFormatMoney(): (amount: number) => string {
  const locale = useLocale()
  const formatNumber = useFormatNumber()
  return (amount) =>
    locale === "ar"
      ? `${formatNumber(amount)} ر.س`
      : `SAR ${formatNumber(amount)}`
}

function yearMonthDate(yearMonth: string): Date {
  const [year, month] = yearMonth.split("-").map(Number)
  return new Date(year, month - 1, 1)
}

/** "YYYY-MM" → "أكتوبر 2026" / "October 2026". */
export function formatMonthIn(locale: Locale, yearMonth: string): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    month: "long",
    year: "numeric",
  }).format(yearMonthDate(yearMonth))
}

export function useFormatMonth(): (yearMonth: string) => string {
  const locale = useLocale()
  const format = new Intl.DateTimeFormat(intlLocale(locale), {
    month: "long",
    year: "numeric",
  })
  return (yearMonth) => format.format(yearMonthDate(yearMonth))
}

/** "YYYY-MM" → compact "أكتوبر 26" / "Oct 26" for dense grids. */
export function useFormatShortMonth(): (yearMonth: string) => string {
  const locale = useLocale()
  const format = new Intl.DateTimeFormat(intlLocale(locale), {
    month: "short",
    year: "2-digit",
  })
  return (yearMonth) => format.format(yearMonthDate(yearMonth))
}

/** "YYYY-MM" → "أكتوبر" / "Oct", where the year is clear from context. */
export function useFormatMonthName(): (yearMonth: string) => string {
  const locale = useLocale()
  const format = new Intl.DateTimeFormat(intlLocale(locale), {
    month: "short",
  })
  return (yearMonth) => format.format(yearMonthDate(yearMonth))
}

/** "YYYY-MM-DD" → "27 ديسمبر" / "Dec 27". */
export function useFormatDayMonth(): (isoDate: string) => string {
  const locale = useLocale()
  const format = new Intl.DateTimeFormat(intlLocale(locale), {
    day: "numeric",
    month: "long",
  })
  return (isoDate) => {
    const [year, month, day] = isoDate.split("-").map(Number)
    return format.format(new Date(year, month - 1, day))
  }
}

/** "4 أكتوبر 2026" / "Oct 4, 2026". */
export function useFormatDate(): (date: Date) => string {
  const locale = useLocale()
  const format = new Intl.DateTimeFormat(intlLocale(locale), {
    day: "numeric",
    month: "short",
    year: "numeric",
  })
  return (date) => format.format(new Date(date))
}

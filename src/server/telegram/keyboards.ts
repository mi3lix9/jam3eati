import type { NotificationLocale } from "@/db/schema"

import { strings } from "./messages"

export type InlineButton =
  | { text: string; callback_data: string }
  | { text: string; web_app: { url: string } }

export type InlineKeyboard = { inline_keyboard: InlineButton[][] }

/**
 * Callback data (≤64 bytes; ids are 36-char uuids):
 * - m:s / m:p / m:l / m:r   menu: status, pay help, language, pending reviews
 * - pa:<paymentId> / pr:<paymentId>   approve / reject a payment
 * - ra:<membershipId> / rc:<id> / rr:<id> / rw:<id>   approve / reject (choice) / reject without note / reject with a reason
 * - pm:<membershipId>   pay flow: chosen circle
 * - pn:<months>   pay flow: chosen month count
 * - px   pay flow: cancel
 */
export type Callback =
  | { kind: "menu"; action: "s" | "p" | "l" | "r" }
  | { kind: "payment"; action: "approve" | "reject"; id: string }
  | {
      kind: "registration"
      action: "approve" | "reject_choice" | "reject" | "reject_note"
      id: string
    }
  | { kind: "pay_circle"; id: string }
  | { kind: "pay_months"; months: number }
  | { kind: "pay_cancel" }

export const cb = {
  menu: (action: "s" | "p" | "l" | "r") => `m:${action}`,
  approvePayment: (id: string) => `pa:${id}`,
  rejectPayment: (id: string) => `pr:${id}`,
  approveRegistration: (id: string) => `ra:${id}`,
  /** Reject button on a card: opens the "with / without reason" choice. */
  rejectRegistrationChoice: (id: string) => `rc:${id}`,
  rejectRegistration: (id: string) => `rr:${id}`,
  rejectRegistrationNote: (id: string) => `rw:${id}`,
  payCircle: (id: string) => `pm:${id}`,
  payMonths: (n: number) => `pn:${n}`,
  payCancel: "px",
}

export function parseCallback(data: string | undefined): Callback | null {
  if (!data) return null
  if (data === "px") return { kind: "pay_cancel" }
  const i = data.indexOf(":")
  if (i < 0) return null
  const key = data.slice(0, i)
  const rest = data.slice(i + 1)
  if (!rest) return null
  switch (key) {
    case "m":
      return rest === "s" || rest === "p" || rest === "l" || rest === "r"
        ? { kind: "menu", action: rest }
        : null
    case "pa":
      return { kind: "payment", action: "approve", id: rest }
    case "pr":
      return { kind: "payment", action: "reject", id: rest }
    case "ra":
      return { kind: "registration", action: "approve", id: rest }
    case "rc":
      return { kind: "registration", action: "reject_choice", id: rest }
    case "rr":
      return { kind: "registration", action: "reject", id: rest }
    case "rw":
      return { kind: "registration", action: "reject_note", id: rest }
    case "pm":
      return { kind: "pay_circle", id: rest }
    case "pn": {
      const months = Number(rest)
      return Number.isInteger(months) && months > 0
        ? { kind: "pay_months", months }
        : null
    }
    default:
      return null
  }
}

/**
 * Mini App URL, only when the app is served over https (Telegram requires
 * it). `to` is an in-app path the Mini App opens after sign-in.
 */
export function appUrl(to?: string): string | null {
  const base = process.env.BETTER_AUTH_URL?.trim().replace(/\/+$/, "")
  if (!base?.startsWith("https://")) return null
  return to ? `${base}/tg?to=${encodeURIComponent(to)}` : `${base}/tg`
}

export function openAppButton(
  locale: NotificationLocale,
  to?: string,
  label?: string
): InlineButton | null {
  const url = appUrl(to)
  return url
    ? { text: label ?? strings(locale).openInApp, web_app: { url } }
    : null
}

/** Keyboard from rows; null buttons and empty rows are dropped; null if empty. */
export function keyboard(
  rows: Array<Array<InlineButton | null>>
): InlineKeyboard | undefined {
  const inline_keyboard = rows
    .map((row) => row.filter((b): b is InlineButton => b !== null))
    .filter((row) => row.length > 0)
  return inline_keyboard.length > 0 ? { inline_keyboard } : undefined
}

export function mainMenu(
  locale: NotificationLocale,
  role: "admin" | "member"
): InlineKeyboard {
  const s = strings(locale)
  return keyboard([
    [
      { text: s.menuStatus, callback_data: cb.menu("s") },
      { text: s.menuPay, callback_data: cb.menu("p") },
    ],
    [openAppButton(locale, undefined, s.menuApp)],
    role === "admin"
      ? [{ text: s.menuPending, callback_data: cb.menu("r") }]
      : [],
    [{ text: s.menuLanguage, callback_data: cb.menu("l") }],
  ])!
}

export function reviewKeyboard(
  locale: NotificationLocale,
  approve: string,
  reject: string,
  openTo?: string
): InlineKeyboard {
  const s = strings(locale)
  return keyboard([
    [
      { text: s.approve, callback_data: approve },
      { text: s.reject, callback_data: reject },
    ],
    [openAppButton(locale, openTo)],
  ])!
}

export function rejectChoiceKeyboard(
  locale: NotificationLocale,
  membershipId: string
): InlineKeyboard {
  const s = strings(locale)
  return keyboard([
    [
      {
        text: s.rejectNoNote,
        callback_data: cb.rejectRegistration(membershipId),
      },
      {
        text: s.rejectWithNote,
        callback_data: cb.rejectRegistrationNote(membershipId),
      },
    ],
  ])!
}

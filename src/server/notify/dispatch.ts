/**
 * Turns a NotificationEvent into messages: resolves recipients (every admin
 * for manager events, the membership's user otherwise), loads fresh data,
 * renders per recipient locale and delivers over each channel the recipient
 * enabled. Deliveries are independent: one failure is logged and never stops
 * the others (nor throws out of dispatch).
 */
import { asc, eq } from "drizzle-orm"

import { db } from "@/db"
import { payment as paymentTable, share, user } from "@/db/schema"
import {
  calendarMonth,
  normalizeSaudiPhone,
  paidByMonth,
  plannedDeductions,
  recordedDeductions,
} from "@/server/domain"
import type { BankAccount } from "@/lib/saudi-banks"
import { bankAccountsFor } from "@/server/iban"
import { getNotificationSettingsMany } from "@/server/notify/settings"
import { deliverTelegram } from "@/server/telegram/deliver"
import { telegramEnabled } from "@/server/telegram/api"
import { sendWhatsAppText, whatsappEnabled } from "@/server/whatsapp/openwa"

import { isManagerEvent } from "./events"
import type { NotificationEvent } from "./events"
import { renderMessage } from "./messages"
import type { MessageData } from "./messages"

interface Recipient {
  id: string
  role: "admin" | "member"
  /** Username when it is a valid Saudi phone, else null. */
  phone: string | null
}

interface Loaded {
  /** The membership's user (the member the event is about). */
  member: {
    id: string
    name: string
    username: string | null
    banned: boolean | null
  }
  membershipId: string
  circleId: string
  data: Omit<MessageData, "link">
}

function toPhone(username: string | null): string | null {
  if (!username) return null
  try {
    return normalizeSaudiPhone(username)
  } catch {
    return null
  }
}

function appUrl(path: string): string | null {
  const base = process.env.BETTER_AUTH_URL?.trim().replace(/\/+$/, "")
  return base ? `${base}${path}` : null
}

function linkFor(event: NotificationEvent, l: Loaded, role: string) {
  if (role === "admin") {
    const circle = `/manager/circles/${l.circleId}`
    return appUrl(
      event.type === "payment_submitted"
        ? `${circle}?receipt=${event.paymentId}`
        : circle
    )
  }
  if (event.type === "reminder_iban_missing") return appUrl("/me/account")
  return appUrl(`/me/circles/${l.membershipId}`)
}

const membershipWith = {
  circle: true,
  user: true,
  shares: { with: { payout: true } },
  allocations: true,
} as const

/** Account members pay into: the earliest-created admin who set one. */
async function managerAccount(): Promise<BankAccount | null> {
  const admins = await db
    .select({ id: user.id, banned: user.banned })
    .from(user)
    .where(eq(user.role, "admin"))
    .orderBy(asc(user.createdAt))
  const accounts = await bankAccountsFor(
    admins.filter((a) => a.banned !== true).map((a) => a.id)
  )
  for (const a of admins) {
    const account = accounts.get(a.id)
    if (account) return account
  }
  return null
}

/** Loads everything an event renders from; null when an entity vanished. */
async function load(event: NotificationEvent): Promise<Loaded | null> {
  const base = {
    memberPhone: null,
    deducted: null,
    note: null,
    months: [] as string[],
    monthIndex: null,
    payTo: null,
  }
  switch (event.type) {
    case "registration_submitted":
    case "registration_approved":
    case "registration_rejected": {
      const m = await db.query.membership.findFirst({
        where: (t, op) => op.eq(t.id, event.membershipId),
        with: { circle: true, user: true },
      })
      if (!m) return null
      return {
        member: m.user,
        membershipId: m.id,
        circleId: m.circleId,
        data: {
          ...base,
          circleName: m.circle.name,
          memberName: m.user.name,
          memberPhone: toPhone(m.user.username),
          amount: null,
          monthsCount: null,
          month: null,
          note:
            event.type === "registration_rejected"
              ? (event.note ?? m.reviewNote)
              : null,
        },
      }
    }
    case "payment_submitted":
    case "payment_approved":
    case "payment_rejected": {
      const p = await db.query.payment.findFirst({
        where: eq(paymentTable.id, event.paymentId),
        with: {
          allocations: true,
          membership: { with: { circle: true, user: true, shares: true } },
        },
      })
      if (!p) return null
      const { circle, user: u, shares } = p.membership
      const monthlyDue = shares.length * circle.baseAmount
      return {
        member: u,
        membershipId: p.membershipId,
        circleId: circle.id,
        data: {
          ...base,
          circleName: circle.name,
          memberName: u.name,
          memberPhone: toPhone(u.username),
          amount: p.amount,
          months: [...new Set(p.allocations.map((a) => a.month))]
            .sort((a, b) => a - b)
            .map((i) => calendarMonth(circle.startMonth, i)),
          monthsCount:
            monthlyDue > 0 && p.amount % monthlyDue === 0
              ? p.amount / monthlyDue
              : null,
          month: null,
          note: event.type === "payment_rejected" ? event.note : null,
        },
      }
    }
    case "payout_sent": {
      const s = await db.query.share.findFirst({
        where: eq(share.id, event.shareId),
        with: {
          payout: true,
          membership: { with: { circle: true, user: true } },
        },
      })
      if (!s) return null
      const { circle, user: u } = s.membership
      return {
        member: u,
        membershipId: s.membershipId,
        circleId: circle.id,
        data: {
          ...base,
          circleName: circle.name,
          memberName: u.name,
          memberPhone: toPhone(u.username),
          amount: s.payout?.amount ?? circle.baseAmount * circle.durationMonths,
          deducted: s.payout?.deducted || null,
          monthsCount: null,
          month:
            s.payoutMonth !== null
              ? calendarMonth(circle.startMonth, s.payoutMonth)
              : null,
          note: null,
        },
      }
    }
    case "reminder_window_open":
    case "reminder_window_closing":
    case "reminder_overdue":
    case "reminder_turn":
    case "reminder_iban_missing": {
      const m = await db.query.membership.findFirst({
        where: (t, op) => op.eq(t.id, event.membershipId),
        with: membershipWith,
      })
      if (!m) return null
      const monthlyDue = m.shares.length * m.circle.baseAmount
      const paid = paidByMonth(
        [...m.allocations, ...recordedDeductions(m.shares)],
        m.circle.durationMonths
      )
      const isTurn = event.type === "reminder_turn"
      const deducted = isTurn
        ? (plannedDeductions({
            baseAmount: m.circle.baseAmount,
            durationMonths: m.circle.durationMonths,
            allocations: m.allocations,
            shares: m.shares,
          }).find((d) => d.month === event.month)?.amount ?? 0)
        : 0
      const unsent = m.shares.filter(
        (s) => s.payoutMonth === event.month && !s.payout
      ).length
      return {
        member: m.user,
        membershipId: m.id,
        circleId: m.circleId,
        data: {
          ...base,
          circleName: m.circle.name,
          memberName: m.user.name,
          memberPhone: toPhone(m.user.username),
          amount: isTurn
            ? unsent * m.circle.baseAmount * m.circle.durationMonths - deducted
            : Math.max(0, monthlyDue - (paid[event.month - 1] ?? 0)),
          deducted: deducted || null,
          monthsCount: null,
          month: calendarMonth(m.circle.startMonth, event.month),
          monthIndex: event.month,
          payTo:
            isTurn || event.type === "reminder_iban_missing"
              ? null
              : await managerAccount(),
          note: null,
        },
      }
    }
  }
}

async function resolveRecipients(
  event: NotificationEvent,
  member: Loaded["member"]
): Promise<Recipient[]> {
  if (!isManagerEvent(event)) {
    return member.banned === true
      ? []
      : [{ id: member.id, role: "member", phone: toPhone(member.username) }]
  }
  const admins = await db
    .select({ id: user.id, username: user.username, banned: user.banned })
    .from(user)
    .where(eq(user.role, "admin"))
  return admins
    .filter((a) => a.banned !== true)
    .map((a) => ({ id: a.id, role: "admin", phone: toPhone(a.username) }))
}

export interface DispatchResult {
  /** Deliveries attempted (recipients × enabled channels). */
  attempted: number
  failed: number
}

/** Never throws for a failed delivery; reports how many failed. */
export async function dispatch(
  event: NotificationEvent
): Promise<DispatchResult> {
  if (process.env.NODE_ENV !== "production") {
    console.log("[notify]", event)
  }
  const loaded = await load(event)
  if (!loaded) {
    console.warn(`notify ${event.type}: entity not found, skipping`)
    return { attempted: 0, failed: 0 }
  }
  const recipients = await resolveRecipients(event, loaded.member)
  if (recipients.length === 0) return { attempted: 0, failed: 0 }
  const settings = await getNotificationSettingsMany(
    recipients.map((r) => r.id)
  )

  const jobs: Array<{
    channel: string
    userId: string
    run: () => Promise<void>
  }> = []
  for (const r of recipients) {
    const s = settings.get(r.id)
    if (!s) continue
    const text = renderMessage(event.type, s.locale, {
      ...loaded.data,
      link: linkFor(event, loaded, r.role),
    })
    if (telegramEnabled() && s.telegramEnabled && s.telegramChatId) {
      const chatId = s.telegramChatId
      jobs.push({
        channel: "telegram",
        userId: r.id,
        run: () =>
          deliverTelegram({
            chatId,
            locale: s.locale,
            text,
            event,
            recipientRole: r.role,
          }),
      })
    }
    if (whatsappEnabled() && s.whatsappEnabled && r.phone) {
      const phone = r.phone
      jobs.push({
        channel: "whatsapp",
        userId: r.id,
        run: () => sendWhatsAppText(phone, text),
      })
    }
  }

  const results = await Promise.allSettled(jobs.map((j) => j.run()))
  let failed = 0
  results.forEach((res, i) => {
    if (res.status === "rejected") {
      failed++
      const { channel, userId } = jobs[i]
      console.error(
        `notify ${event.type} via ${channel} to user ${userId} failed`,
        res.reason instanceof Error ? res.reason.message : res.reason
      )
    }
  })
  return { attempted: jobs.length, failed }
}

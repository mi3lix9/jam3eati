import { relations, sql } from "drizzle-orm"
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"

import { user } from "./auth-schema"

export * from "./auth-schema"

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID())

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`)

const INVITE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"

/** 8 random URL-safe characters (no look-alikes: 0/o, 1/l/i). */
export function generateInviteCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return Array.from(
    bytes,
    (b) => INVITE_ALPHABET[b % INVITE_ALPHABET.length]
  ).join("")
}

/**
 * Money is stored as integer whole currency units (SAR).
 * Months are 1-based indexes into the circle: month 1 = startMonth.
 */

export const circleStatus = ["draft", "active", "completed"] as const
export type CircleStatus = (typeof circleStatus)[number]

export const circle = sqliteTable("circle", {
  id: id(),
  name: text("name").notNull(),
  /** Monthly contribution per share, e.g. 500. */
  baseAmount: integer("base_amount").notNull(),
  /** Number of months; one share pays out baseAmount * durationMonths. */
  durationMonths: integer("duration_months").notNull(),
  /** First month of the circle, "YYYY-MM". */
  startMonth: text("start_month").notNull(),
  /** Payouts per month. Capacity = slotsPerMonth * durationMonths shares. */
  slotsPerMonth: integer("slots_per_month").notNull().default(1),
  /** Short URL-safe code in the public registration link. */
  inviteCode: text("invite_code")
    .notNull()
    .unique()
    .$defaultFn(() => generateInviteCode()),
  registrationOpen: integer("registration_open", { mode: "boolean" })
    .notNull()
    .default(true),
  /** Max shares one person may hold; null = unlimited. */
  maxSlotsPerPerson: integer("max_slots_per_person"),
  status: text("status", { enum: circleStatus }).notNull().default("draft"),
  createdAt: createdAt(),
})

export const membershipStatus = ["pending", "approved", "rejected"] as const
export type MembershipStatus = (typeof membershipStatus)[number]

/** A person's participation in a circle. */
export const membership = sqliteTable(
  "membership",
  {
    id: id(),
    circleId: text("circle_id")
      .notNull()
      .references(() => circle.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    /** Pending registrations hold their slots; rejecting frees them. */
    status: text("status", { enum: membershipStatus })
      .notNull()
      .default("pending"),
    createdAt: createdAt(),
    reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }),
    reviewedBy: text("reviewed_by").references(() => user.id),
    reviewNote: text("review_note"),
  },
  (t) => [uniqueIndex("membership_circle_user_uq").on(t.circleId, t.userId)]
)

/** One share = baseAmount per month, paid out once in payoutMonth. */
export const share = sqliteTable(
  "share",
  {
    id: id(),
    circleId: text("circle_id")
      .notNull()
      .references(() => circle.id, { onDelete: "cascade" }),
    membershipId: text("membership_id")
      .notNull()
      .references(() => membership.id, { onDelete: "cascade" }),
    /** 1..durationMonths; set at registration, null for manager-added shares until assigned. */
    payoutMonth: integer("payout_month"),
    createdAt: createdAt(),
  },
  (t) => [
    index("share_circle_idx").on(t.circleId),
    index("share_membership_idx").on(t.membershipId),
  ]
)

export const paymentStatus = ["pending", "approved", "rejected"] as const
export type PaymentStatus = (typeof paymentStatus)[number]

/** A transfer the member reports, with a receipt image. */
export const payment = sqliteTable(
  "payment",
  {
    id: id(),
    membershipId: text("membership_id")
      .notNull()
      .references(() => membership.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(),
    /** Path relative to UPLOAD_DIR. */
    receiptPath: text("receipt_path").notNull(),
    note: text("note"),
    status: text("status", { enum: paymentStatus })
      .notNull()
      .default("pending"),
    submittedAt: createdAt(),
    reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }),
    reviewedBy: text("reviewed_by").references(() => user.id),
    reviewNote: text("review_note"),
  },
  (t) => [
    index("payment_membership_idx").on(t.membershipId),
    index("payment_status_idx").on(t.status),
  ]
)

/** Portion of an approved payment applied to one month of a membership. */
export const allocation = sqliteTable(
  "allocation",
  {
    id: id(),
    paymentId: text("payment_id")
      .notNull()
      .references(() => payment.id, { onDelete: "cascade" }),
    membershipId: text("membership_id")
      .notNull()
      .references(() => membership.id, { onDelete: "cascade" }),
    month: integer("month").notNull(),
    amount: integer("amount").notNull(),
  },
  (t) => [index("allocation_membership_month_idx").on(t.membershipId, t.month)]
)

/** Money the manager sent for one share in its payout month. */
export const payout = sqliteTable(
  "payout",
  {
    id: id(),
    shareId: text("share_id")
      .notNull()
      .references(() => share.id, { onDelete: "cascade" }),
    /** What was actually sent, i.e. after `deducted`. */
    amount: integer("amount").notNull(),
    /**
     * The member's own unpaid contribution for the payout month, kept back
     * from this payout. Counts as paid for that month (see domain.ts).
     */
    deducted: integer("deducted").notNull().default(0),
    sentAt: integer("sent_at", { mode: "timestamp_ms" }).notNull(),
    /** Optional transfer proof, path relative to UPLOAD_DIR. */
    proofPath: text("proof_path"),
    note: text("note"),
  },
  (t) => [uniqueIndex("payout_share_uq").on(t.shareId)]
)

export const circleRelations = relations(circle, ({ many }) => ({
  memberships: many(membership),
  shares: many(share),
}))

export const membershipRelations = relations(membership, ({ one, many }) => ({
  circle: one(circle, {
    fields: [membership.circleId],
    references: [circle.id],
  }),
  user: one(user, { fields: [membership.userId], references: [user.id] }),
  shares: many(share),
  payments: many(payment),
  allocations: many(allocation),
}))

export const shareRelations = relations(share, ({ one }) => ({
  circle: one(circle, { fields: [share.circleId], references: [circle.id] }),
  membership: one(membership, {
    fields: [share.membershipId],
    references: [membership.id],
  }),
  /** Reverse side of payout.share; null until the payout is sent. */
  payout: one(payout),
}))

export const paymentRelations = relations(payment, ({ one, many }) => ({
  membership: one(membership, {
    fields: [payment.membershipId],
    references: [membership.id],
  }),
  allocations: many(allocation),
}))

export const allocationRelations = relations(allocation, ({ one }) => ({
  payment: one(payment, {
    fields: [allocation.paymentId],
    references: [payment.id],
  }),
  membership: one(membership, {
    fields: [allocation.membershipId],
    references: [membership.id],
  }),
}))

export const payoutRelations = relations(payout, ({ one }) => ({
  share: one(share, { fields: [payout.shareId], references: [share.id] }),
}))

export const notificationLocale = ["ar", "en"] as const
export type NotificationLocale = (typeof notificationLocale)[number]

/**
 * Per-user messaging: the linked Telegram private chat and which channels
 * get notifications. A missing row means defaults (see
 * src/server/notify/settings.ts): both channels on, Arabic, Telegram unlinked.
 * WhatsApp goes to the user's phone number (their username) through OpenWA.
 */
export const notificationSettings = sqliteTable("notification_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** Telegram user id = id of the private chat with the bot; null = not linked. */
  telegramChatId: text("telegram_chat_id").unique(),
  telegramUsername: text("telegram_username"),
  telegramLinkedAt: integer("telegram_linked_at", { mode: "timestamp_ms" }),
  telegramEnabled: integer("telegram_enabled", { mode: "boolean" })
    .notNull()
    .default(true),
  whatsappEnabled: integer("whatsapp_enabled", { mode: "boolean" })
    .notNull()
    .default(true),
  locale: text("locale", { enum: notificationLocale }).notNull().default("ar"),
})

/**
 * Where a user receives money: their IBAN and bank. Members get payouts there;
 * the manager's go into the monthly payment reminders. No row = not set.
 */
export const bankAccount = sqliteTable("bank_account", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** Canonical "SA" + 22 digits (normalizeIban). */
  iban: text("iban").notNull(),
  /** Name the user typed; null = detected from the IBAN (detectBank). */
  bankName: text("bank_name"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
})

/** One-time token behind the "Connect Telegram" deep link (t.me/<bot>?start=<token>). */
export const telegramLinkToken = sqliteTable("telegram_link_token", {
  token: text("token").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
})

/**
 * Scheduled reminders already sent: one per membership, circle month, kind and
 * day (payment reminders repeat daily until paid).
 */
export const reminderLog = sqliteTable(
  "reminder_log",
  {
    id: id(),
    membershipId: text("membership_id")
      .notNull()
      .references(() => membership.id, { onDelete: "cascade" }),
    /** Circle month (1-based) the reminder is about. */
    month: integer("month").notNull(),
    /** e.g. "window_open", "window_closing", "overdue", "turn", or "manual" (sent by the manager). */
    kind: text("kind").notNull(),
    /** Riyadh day "YYYY-MM-DD"; "" for reminders sent once per month. */
    day: text("day").notNull().default(""),
    sentAt: createdAt(),
  },
  (t) => [
    uniqueIndex("reminder_log_uq").on(t.membershipId, t.month, t.kind, t.day),
  ]
)

export const notificationSettingsRelations = relations(
  notificationSettings,
  ({ one }) => ({
    user: one(user, {
      fields: [notificationSettings.userId],
      references: [user.id],
    }),
  })
)

/**
 * Everything that can trigger a notification. Events carry ids only; the
 * dispatcher loads fresh data when rendering, so an event is cheap to emit.
 *
 * Audience:
 * - registration_submitted, payment_submitted → managers (every admin)
 * - everything else → the member who owns the membership
 */
export type NotificationEvent =
  /** A member registered (or re-applied) in a draft circle. */
  | { type: "registration_submitted"; membershipId: string }
  | { type: "registration_approved"; membershipId: string }
  | { type: "registration_rejected"; membershipId: string; note: string | null }
  /** A member reported a transfer with a receipt. */
  | { type: "payment_submitted"; paymentId: string }
  | { type: "payment_approved"; paymentId: string }
  | { type: "payment_rejected"; paymentId: string; note: string }
  /** The manager sent the payout for one share. */
  | { type: "payout_sent"; shareId: string }
  /** Scheduled (src/server/notify/reminders.ts): the collection window for `month` opened. */
  | { type: "reminder_window_open"; membershipId: string; month: number }
  /** Scheduled: the window for `month` closes soon and it is not fully paid. */
  | { type: "reminder_window_closing"; membershipId: string; month: number }
  /** Scheduled: the window for `month` closed and it is still unpaid. */
  | { type: "reminder_overdue"; membershipId: string; month: number }
  /** Scheduled: `month` is this member's turn; they get the payout minus their contribution. */
  | { type: "reminder_turn"; membershipId: string; month: number }
  /** Scheduled: `month` is this member's payout month and they have no IBAN yet. */
  | { type: "reminder_iban_missing"; membershipId: string; month: number }

export type NotificationEventType = NotificationEvent["type"]

export const managerEvents = [
  "registration_submitted",
  "payment_submitted",
] as const satisfies ReadonlyArray<NotificationEventType>

export function isManagerEvent(event: NotificationEvent): boolean {
  return (managerEvents as ReadonlyArray<string>).includes(event.type)
}

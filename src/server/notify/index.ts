/**
 * Outgoing notifications (Telegram + WhatsApp via OpenWA).
 *
 * Call `notify(event)` after a state change has been committed. It returns at
 * once and never throws: delivery runs in the background, and failures are
 * logged, never surfaced to the user who triggered the change.
 *
 * Recipients are resolved from the event: "manager" events go to every admin,
 * "member" events to the membership's user. Each recipient gets the event on
 * the channels they enabled (see src/server/notify/settings.ts).
 */
import { dispatch } from "./dispatch"
import type { NotificationEvent } from "./events"

export type { NotificationEvent } from "./events"

export function notify(event: NotificationEvent): void {
  void dispatch(event).catch((error: unknown) => {
    console.error(`notify ${event.type} failed`, error)
  })
}

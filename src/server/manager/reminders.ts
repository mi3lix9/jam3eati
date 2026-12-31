import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"

import { requireUser } from "@/server/guard"
import { sendManualReminders } from "@/server/manager/reminders-core"
import type { RemindOutcome } from "@/server/manager/reminders-core"

export type { RemindOutcome } from "@/server/manager/reminders-core"

/** Sends the payment reminder now: to these members, or to everyone who owes. */
export const remindMembers = createServerFn({ method: "POST" })
  .validator(
    z.object({
      circleId: z.string().min(1),
      membershipIds: z.array(z.string().min(1)).min(1).max(5000).optional(),
    })
  )
  .handler(async ({ data }): Promise<RemindOutcome[]> => {
    await requireUser({ role: "admin" })
    return sendManualReminders({ ...data, now: new Date() })
  })

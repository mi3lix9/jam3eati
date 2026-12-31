import { createServerFn } from "@tanstack/react-start"
import { eq } from "drizzle-orm"
import { z } from "zod"

import { db } from "@/db"
import { payment } from "@/db/schema"
import { requireUser } from "@/server/guard"
import {
  approvePaymentAs,
  loadCirclePayments,
  rejectPaymentAs,
} from "@/server/manager/payments-core"
import type { ReviewPayment } from "@/server/manager/payments-core"

export type { ReviewPayment } from "@/server/manager/payments-core"

/** Pending and reviewed payments of one circle, newest first. */
export const listCirclePayments = createServerFn({ method: "GET" })
  .validator(z.object({ circleId: z.string().min(1) }))
  .handler(async ({ data }): Promise<ReviewPayment[]> => {
    await requireUser({ role: "admin" })
    return loadCirclePayments(data.circleId)
  })

export const countPendingPayments = createServerFn({ method: "GET" }).handler(
  async (): Promise<number> => {
    await requireUser({ role: "admin" })
    const rows = await db
      .select({ id: payment.id })
      .from(payment)
      .where(eq(payment.status, "pending"))
    return rows.length
  }
)

export const approvePayment = createServerFn({ method: "POST" })
  .validator(z.object({ paymentId: z.string().min(1) }))
  .handler(async ({ data }) => {
    const session = await requireUser({ role: "admin" })
    await approvePaymentAs(session.user.id, data.paymentId)
  })

export const rejectPayment = createServerFn({ method: "POST" })
  .validator(
    z.object({ paymentId: z.string().min(1), note: z.string().trim().min(1) })
  )
  .handler(async ({ data }) => {
    const session = await requireUser({ role: "admin" })
    await rejectPaymentAs(session.user.id, data.paymentId, data.note)
  })

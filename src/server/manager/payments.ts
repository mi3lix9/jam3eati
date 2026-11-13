import { createServerFn } from "@tanstack/react-start"
import { eq } from "drizzle-orm"
import { z } from "zod"

import { db } from "@/db"
import { payment } from "@/db/schema"
import { requireUser } from "@/server/guard"
import {
  approvePaymentAs,
  loadPaymentQueue,
  rejectPaymentAs,
} from "@/server/manager/payments-core"
import type { PaymentQueue } from "@/server/manager/payments-core"

export type {
  PaymentQueue,
  ReviewPayment,
} from "@/server/manager/payments-core"

export const listPayments = createServerFn({ method: "GET" }).handler(
  async (): Promise<PaymentQueue> => {
    await requireUser({ role: "admin" })
    return loadPaymentQueue()
  }
)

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

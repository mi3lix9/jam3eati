import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"

import { requireUser } from "@/server/guard"
import {
  findMembership,
  loadMemberCircles,
  submitPaymentAs,
  toMemberCircle,
} from "@/server/member/circles-core"
import type {
  MemberCircle,
  MemberCircleDetail,
} from "@/server/member/circles-core"

export type {
  MemberCircle,
  MemberCircleDetail,
  MemberMonth,
  MemberPayment,
  MemberPayout,
} from "@/server/member/circles-core"

export const getMyCircles = createServerFn({ method: "GET" }).handler(
  async (): Promise<MemberCircle[]> => {
    const session = await requireUser()
    return loadMemberCircles(session.user.id)
  }
)

/** One membership of the signed-in user, with payment history. */
export const getMyCircle = createServerFn({ method: "GET" })
  .validator(z.object({ membershipId: z.string().min(1) }))
  .handler(async ({ data }): Promise<MemberCircleDetail> => {
    const session = await requireUser()
    const row = await findMembership(data.membershipId, session.user.id)
    return {
      ...toMemberCircle(row, new Date()),
      payments: row.payments
        .map((p) => ({
          id: p.id,
          amount: p.amount,
          status: p.status,
          submittedAt: p.submittedAt,
          receiptPath: p.receiptPath,
          note: p.note,
          reviewNote: p.reviewNote,
          months: p.allocations.map((a) => a.month).sort((a, b) => a - b),
        }))
        .sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime()),
    }
  })

export const submitPayment = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    if (!(data instanceof FormData)) throw new Error("invalid_input")
    return data
  })
  .handler(async ({ data }) => {
    const session = await requireUser()
    const receipt = data.get("receipt")
    if (!(receipt instanceof File)) throw new Error("invalid_file")
    const note = data.get("note")
    await submitPaymentAs(session.user.id, {
      membershipId: String(data.get("membershipId") ?? ""),
      months: Number(data.get("months")),
      note: typeof note === "string" ? note : undefined,
      receipt,
    })
  })

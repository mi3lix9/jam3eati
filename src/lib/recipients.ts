/** Who receives in a month, one entry per person. Pure. */
import type { BankAccount } from "@/lib/saudi-banks"
import type { CircleShare } from "@/server/manager/circles"

/** One person receiving in a month, all their shares of it together. */
export interface Recipient {
  membershipId: string
  month: number
  name: string
  bankAccount: BankAccount | null
  /** What is left to send, or what was sent once `sentAt` is set. */
  amount: number
  /** Their own contribution kept back from what is left to send. */
  deduction: number
  /** null while any of their shares is unsent. */
  sentAt: Date | null
  proofPath: string | null
  note: string | null
  contribution: "deducted" | "paid" | "owed"
  needsReview: boolean
}

export function recipientsOf(
  shares: CircleShare[],
  month: number
): Recipient[] {
  const receiving = shares.filter((s) => s.payoutMonth === month)
  const ids = [...new Set(receiving.map((s) => s.membershipId))]
  return ids.map((id) => {
    const group = receiving.filter((s) => s.membershipId === id)
    const [first] = group
    const unsent = group.filter((s) => !s.payout)
    const sent = group.flatMap((s) => (s.payout ? [s.payout] : []))
    const deduction = unsent.reduce((sum, s) => sum + s.deduction, 0)
    return {
      membershipId: first.membershipId,
      month,
      name: first.memberName,
      bankAccount: first.bankAccount,
      amount:
        unsent.length > 0
          ? unsent.reduce((sum, s) => sum + s.netAmount, 0)
          : sent.reduce((sum, p) => sum + p.amount, 0),
      deduction,
      sentAt: unsent.length > 0 ? null : sent[0].sentAt,
      proofPath: sent.find((p) => p.proofPath)?.proofPath ?? null,
      note: sent.find((p) => p.note)?.note ?? null,
      contribution:
        deduction > 0 || sent.some((p) => p.deducted > 0)
          ? "deducted"
          : first.contributionPaid
            ? "paid"
            : "owed",
      needsReview: unsent.some((s) => s.needsReview),
    }
  })
}

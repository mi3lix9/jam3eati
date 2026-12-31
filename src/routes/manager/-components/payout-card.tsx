import { useRef, useState } from "react"
import { Link, useRouter } from "@tanstack/react-router"
import { CopyIcon, PaperclipIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { useFormatMoney, useLocale, useT } from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import { bankLabel } from "@/lib/saudi-banks"
import type { BankAccount } from "@/lib/saudi-banks"
import type { CircleShare } from "@/server/manager/circles"
import { markPayoutSent } from "@/server/manager/circles"

import { useFormatDate } from "./shared"

/** One person receiving in a month, all their shares of it together. */
export interface Recipient {
  membershipId: string
  name: string
  bankAccount: BankAccount | null
  /** What is left to send, or what was sent once `sentAt` is set. */
  amount: number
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
    const deducted =
      unsent.some((s) => s.deduction > 0) || sent.some((p) => p.deducted > 0)
    return {
      membershipId: first.membershipId,
      name: first.memberName,
      bankAccount: first.bankAccount,
      amount:
        unsent.length > 0
          ? unsent.reduce((sum, s) => sum + s.netAmount, 0)
          : sent.reduce((sum, p) => sum + p.amount, 0),
      sentAt: unsent.length > 0 ? null : sent[0].sentAt,
      proofPath: sent.find((p) => p.proofPath)?.proofPath ?? null,
      note: sent.find((p) => p.note)?.note ?? null,
      contribution: deducted
        ? "deducted"
        : first.contributionPaid
          ? "paid"
          : "owed",
      needsReview: unsent.some((s) => s.needsReview),
    }
  })
}

/** Name, amount, whether they have to pay, and one action. */
export function PayoutCard({
  recipient: r,
  circleId,
  month,
  showHistory = false,
}: {
  recipient: Recipient
  circleId: string
  month: number
  /** Adds when it was sent, the proof and the note. */
  showHistory?: boolean
}) {
  const t = useT()
  const formatMoney = useFormatMoney()
  const formatDate = useFormatDate()
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-3.5">
      <div className="flex min-w-0 flex-col">
        <span className="truncate font-semibold">{r.name}</span>
        <span className="text-xl font-bold tabular-nums">
          {formatMoney(r.amount)}
        </span>
        {!r.sentAt ? (
          <span
            className={
              r.contribution === "paid"
                ? "text-xs text-emerald-700 dark:text-success"
                : r.contribution === "owed"
                  ? "text-xs text-destructive"
                  : "text-xs text-muted-foreground"
            }
          >
            {t(
              r.contribution === "paid"
                ? "manager.payouts.paid"
                : r.contribution === "owed"
                  ? "manager.payouts.mustPay"
                  : "manager.payouts.noPay"
            )}
          </span>
        ) : (
          showHistory && (
            <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
              {t("manager.payouts.sentAt", { date: formatDate(r.sentAt) })}
              {r.proofPath && (
                <a
                  href={`/api/files/${r.proofPath}`}
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-4"
                >
                  {t("manager.payouts.viewProof")}
                </a>
              )}
              {r.note && <span>{r.note}</span>}
            </span>
          )
        )}
      </div>
      {r.sentAt ? (
        <span className="shrink-0 text-sm font-semibold text-emerald-700 dark:text-success">
          {t("manager.payouts.sentDone")}
        </span>
      ) : r.needsReview ? (
        <Button variant="outline" className="h-11 rounded-xl" asChild>
          <Link to="/manager/payments" search={{ circleId }}>
            {t("manager.payouts.review")}
          </Link>
        </Button>
      ) : (
        <TransferDialog recipient={r} month={month} />
      )}
    </div>
  )
}

/** Copy the IBAN, transfer in the bank app, then record it here. */
function TransferDialog({
  recipient: r,
  month,
}: {
  recipient: Recipient
  month: number
}) {
  const t = useT()
  const locale = useLocale()
  const router = useRouter()
  const formatMoney = useFormatMoney()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [proof, setProof] = useState<File | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  async function onConfirm() {
    const form = new FormData()
    form.set("membershipId", r.membershipId)
    form.set("month", String(month))
    form.set("amount", String(r.amount))
    if (proof) form.set("proof", proof)
    setPending(true)
    try {
      await markPayoutSent({ data: form })
      toast.success(t("manager.payouts.saved"))
      setOpen(false)
      await router.invalidate()
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setProof(null)
      }}
    >
      <DialogTrigger asChild>
        <Button className="h-11 rounded-xl px-4">
          {t("manager.payouts.transfer")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <div className="flex flex-col">
          <DialogTitle>
            {t("manager.payouts.transferTo", { name: r.name })}
          </DialogTitle>
          <DialogDescription className="text-2xl font-bold text-foreground tabular-nums">
            {formatMoney(r.amount)}
          </DialogDescription>
        </div>
        {r.bankAccount ? (
          <IbanCopy
            iban={r.bankAccount.iban}
            bank={bankLabel(r.bankAccount, locale)}
          />
        ) : (
          <p className="text-sm text-amber-700 dark:text-amber-400">
            {t("manager.payouts.noIban")}
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          className="h-11 rounded-xl"
          onClick={() => fileInput.current?.click()}
        >
          <PaperclipIcon />
          <span className="truncate" dir="auto">
            {proof ? proof.name : t("manager.payouts.proof")}
          </span>
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
          className="sr-only"
          tabIndex={-1}
          aria-label={t("manager.payouts.proof")}
          onChange={(event) => setProof(event.target.files?.[0] ?? null)}
        />
        <Button
          className="h-11 rounded-xl"
          disabled={pending}
          onClick={onConfirm}
        >
          {pending && <Spinner />}
          {t("manager.payouts.sent")}
        </Button>
      </DialogContent>
    </Dialog>
  )
}

/** Bank and IBAN in groups of four, tap to copy (for the bank app). */
function IbanCopy({ iban, bank }: { iban: string; bank: string | null }) {
  const t = useT()
  return (
    <button
      type="button"
      className="flex items-center justify-between gap-2 rounded-xl bg-muted px-3 py-2.5 text-start"
      title={t("manager.payouts.copyIban")}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(iban)
          toast.success(t("manager.payouts.ibanCopied"))
        } catch {
          toast.error(t("common.error"))
        }
      }}
    >
      <span className="flex min-w-0 flex-col">
        {bank && <span className="text-xs text-muted-foreground">{bank}</span>}
        <bdi className="text-[0.8rem] tabular-nums" dir="ltr">
          {iban.replace(/(.{4})(?=.)/g, "$1 ")}
        </bdi>
      </span>
      <CopyIcon className="size-4 shrink-0" />
    </button>
  )
}

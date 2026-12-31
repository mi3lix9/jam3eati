import { useRef, useState } from "react"
import { useRouter } from "@tanstack/react-router"
import { CheckIcon, CopyIcon, PaperclipIcon } from "lucide-react"
import { toast } from "sonner"

import { BottomSheet } from "@/components/bottom-sheet"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useFormatMoney, useLocale, useT } from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import type { Recipient } from "@/lib/recipients"
import { bankLabel } from "@/lib/saudi-banks"
import { markPayoutSent } from "@/server/manager/circles"

/** Copy the IBAN, transfer in the bank app, then record it here. */
export function TransferSheet({
  recipient,
  onClose,
}: {
  recipient: Recipient | null
  onClose: () => void
}) {
  const t = useT()
  return (
    <BottomSheet
      open={recipient !== null}
      onClose={onClose}
      title={
        recipient && t("manager.payouts.transferTo", { name: recipient.name })
      }
    >
      {recipient && (
        <TransferForm
          key={`${recipient.membershipId}-${recipient.month}`}
          recipient={recipient}
          onDone={onClose}
        />
      )}
    </BottomSheet>
  )
}

function TransferForm({
  recipient: r,
  onDone,
}: {
  recipient: Recipient
  onDone: () => void
}) {
  const t = useT()
  const locale = useLocale()
  const router = useRouter()
  const formatMoney = useFormatMoney()
  const [pending, setPending] = useState(false)
  const [proof, setProof] = useState<File | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  async function onConfirm() {
    const form = new FormData()
    form.set("membershipId", r.membershipId)
    form.set("month", String(r.month))
    form.set("amount", String(r.amount))
    if (proof) form.set("proof", proof)
    setPending(true)
    try {
      await markPayoutSent({ data: form })
      toast.success(t("manager.payouts.saved"))
      onDone()
      await router.invalidate()
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col">
        <span className="text-3xl font-bold tabular-nums">
          {formatMoney(r.amount)}
        </span>
        {r.deduction > 0 && (
          <span className="text-sm text-muted-foreground tabular-nums">
            {t("manager.payouts.breakdown", {
              total: formatMoney(r.amount + r.deduction),
              deducted: formatMoney(r.deduction),
            })}
          </span>
        )}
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
        className="h-12 rounded-xl"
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
        className="h-12 rounded-xl text-base"
        disabled={pending}
        onClick={onConfirm}
      >
        {pending ? <Spinner /> : <CheckIcon />}
        {t("manager.payouts.sent")}
      </Button>
    </div>
  )
}

/** Bank and IBAN in groups of four, tap to copy (for the bank app). */
function IbanCopy({ iban, bank }: { iban: string; bank: string | null }) {
  const t = useT()
  return (
    <button
      type="button"
      className="flex min-h-14 items-center justify-between gap-2 rounded-xl bg-muted px-3 py-2.5 text-start"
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

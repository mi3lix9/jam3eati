import { useState } from "react"
import { useRouter } from "@tanstack/react-router"
import { CheckIcon } from "lucide-react"
import { cn } from "cn"
import { toast } from "sonner"

import { BottomSheet } from "@/components/bottom-sheet"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import {
  useCount,
  useFormatDate,
  useFormatMoney,
  useFormatShortMonth,
  useLocale,
  useT,
} from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import { calendarMonth } from "@/server/domain"
import type { ReviewPayment } from "@/server/manager/payments"
import { approvePayment, rejectPayment } from "@/server/manager/payments"

import { Pill } from "./panel"
import { UploadPreview } from "./shared"

/** One receipt: approve it, or reject it with a reason the member sees. */
export function ReceiptSheet({
  payment,
  onClose,
}: {
  payment: ReviewPayment | null
  onClose: () => void
}) {
  const t = useT()
  const formatDate = useFormatDate()
  return (
    <BottomSheet
      open={payment !== null}
      onClose={onClose}
      title={
        payment && t("manager.receipt.title", { name: payment.memberName })
      }
      description={
        payment &&
        `${payment.circleName} · ${t("manager.payments.submitted", {
          date: formatDate(payment.submittedAt),
        })}`
      }
    >
      {payment && (
        <ReceiptReview key={payment.id} payment={payment} onDone={onClose} />
      )}
    </BottomSheet>
  )
}

const REASONS = [
  "manager.receipt.reasonAmount",
  "manager.receipt.reasonUnclear",
  "manager.receipt.reasonMissing",
] as const

function ReceiptReview({
  payment: p,
  onDone,
}: {
  payment: ReviewPayment
  onDone: () => void
}) {
  const t = useT()
  const count = useCount()
  const router = useRouter()
  const formatMoney = useFormatMoney()
  const [rejecting, setRejecting] = useState(false)
  const [note, setNote] = useState("")
  const [pending, setPending] = useState(false)
  const matches =
    p.monthlyDue > 0 && p.amount > 0 && p.amount % p.monthlyDue === 0

  async function decide(action: () => Promise<unknown>, done: string) {
    setPending(true)
    try {
      await action()
      toast.success(done)
      onDone()
      await router.invalidate()
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-3">
        <UploadPreview
          path={p.receiptPath}
          label={t("manager.payments.receipt")}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-2xl font-bold tabular-nums">
            {formatMoney(p.amount)}
          </span>
          <span
            className={
              matches
                ? "text-emerald-800 dark:text-success"
                : "text-destructive"
            }
          >
            {matches
              ? t("manager.receipt.matches", {
                  months: count("month", p.amount / p.monthlyDue),
                })
              : t("manager.payments.notMultiple")}
          </span>
          <span className="text-muted-foreground tabular-nums">
            {t("manager.payments.monthlyDue", {
              amount: formatMoney(p.monthlyDue),
            })}
          </span>
        </div>
      </div>
      {p.note && (
        <p className="rounded-xl bg-muted px-3 py-2">
          <span className="block text-xs text-muted-foreground">
            {t("manager.payments.memberNote")}
          </span>
          {p.note}
        </p>
      )}

      {p.status !== "pending" ? (
        <PaymentResult payment={p} />
      ) : rejecting ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (!note.trim()) return
            void decide(
              () => rejectPayment({ data: { paymentId: p.id, note } }),
              t("manager.payments.rejected")
            )
          }}
        >
          <div className="flex flex-wrap gap-2">
            {REASONS.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={note === t(key)}
                onClick={() => setNote(t(key))}
                className={cn(
                  "min-h-11 rounded-xl border px-3.5 font-medium transition-colors",
                  note === t(key)
                    ? "border-foreground bg-foreground text-background"
                    : "hover:bg-muted"
                )}
              >
                {t(key)}
              </button>
            ))}
          </div>
          <Field>
            <FieldLabel htmlFor="reject-reason">
              {t("manager.payments.rejectReason")}
            </FieldLabel>
            <Input
              id="reject-reason"
              className="h-12 rounded-xl"
              autoComplete="off"
              required
              value={note}
              onChange={(event) => setNote(event.currentTarget.value)}
            />
            <FieldDescription>
              {t("manager.payments.rejectHint")}
            </FieldDescription>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="submit"
              variant="destructive"
              className="h-12 rounded-xl"
              disabled={pending || !note.trim()}
            >
              {pending && <Spinner />}
              {t("manager.payments.rejectTitle")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-12 rounded-xl"
              onClick={() => setRejecting(false)}
            >
              {t("common.back")}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-1">
          <Button
            className="h-12 rounded-xl text-base"
            disabled={pending || !matches}
            onClick={() =>
              decide(
                () => approvePayment({ data: { paymentId: p.id } }),
                t("manager.payments.approved")
              )
            }
          >
            {pending ? <Spinner /> : <CheckIcon />}
            {t("manager.receipt.approve")}
          </Button>
          <Button
            variant="ghost"
            className="h-12 rounded-xl text-destructive hover:text-destructive"
            disabled={pending}
            onClick={() => setRejecting(true)}
          >
            {t("manager.receipt.reject")}
          </Button>
        </div>
      )}
    </div>
  )
}

/** Status of a payment, the months it paid, and why it was rejected. */
export function PaymentResult({ payment: p }: { payment: ReviewPayment }) {
  const t = useT()
  const formatShortMonth = useFormatShortMonth()
  const separator = useLocale() === "ar" ? "، " : ", "
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <Pill
        tone={
          p.status === "approved"
            ? "ok"
            : p.status === "rejected"
              ? "late"
              : "info"
        }
      >
        {t(`payment.${p.status}`)}
      </Pill>
      {p.months.length > 0 && (
        <span className="text-muted-foreground">
          {p.months
            .map((m) => formatShortMonth(calendarMonth(p.circleStartMonth, m)))
            .join(separator)}
        </span>
      )}
      {p.reviewNote && (
        <span className="text-muted-foreground">{p.reviewNote}</span>
      )}
    </div>
  )
}

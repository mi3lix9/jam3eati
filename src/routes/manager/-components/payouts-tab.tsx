import { useState } from "react"
import { useRouter } from "@tanstack/react-router"
import { CopyIcon, SendIcon } from "lucide-react"
import { cn } from "cn"
import { toast } from "sonner"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { useFormatMoney, useFormatMonth, useLocale, useT } from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import { bankLabel } from "@/lib/saudi-banks"
import { calendarMonth } from "@/server/domain"
import type { CircleDetail, CircleShare } from "@/server/manager/circles"
import { markPayoutSent } from "@/server/manager/circles"

import { UploadPreview, useFormatDate } from "./shared"

export function PayoutsTab({ detail }: { detail: CircleDetail }) {
  const t = useT()
  const { circle, currentMonth, shares } = detail

  if (circle.status === "draft") {
    return (
      <Alert>
        <AlertDescription>{t("manager.payouts.draftHint")}</AlertDescription>
      </Alert>
    )
  }
  const months = Array.from({ length: circle.durationMonths }, (_, i) => i + 1)
  const sections = [
    { title: null, months: months.filter((m) => m >= currentMonth) },
    {
      title: t("manager.payouts.past"),
      months: months.filter((m) => m < currentMonth),
    },
  ].filter((section) => section.months.length > 0)

  return (
    <div className="flex flex-col gap-3">
      {sections.map((section) => (
        <div key={section.title ?? "upcoming"} className="flex flex-col gap-3">
          {section.title && (
            <h2 className="mt-2 text-sm font-medium text-muted-foreground">
              {section.title}
            </h2>
          )}
          {section.months.map((month) => (
            <PayoutMonth
              key={month}
              month={month}
              detail={detail}
              shares={shares.filter((s) => s.payoutMonth === month)}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

function PayoutMonth({
  month,
  detail,
  shares,
}: {
  month: number
  detail: CircleDetail
  shares: CircleShare[]
}) {
  const t = useT()
  const locale = useLocale()
  const formatMonth = useFormatMonth()
  const formatMoney = useFormatMoney()
  const formatDate = useFormatDate()
  const { circle } = detail
  const amount = circle.baseAmount * circle.durationMonths
  const label = formatMonth(calendarMonth(circle.startMonth, month))
  const isCurrent = month === detail.currentMonth
  const sent = shares.filter((s) => s.payout).length

  return (
    <Card size="sm" className={cn(isCurrent && "ring-2 ring-primary")}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {label}
          {isCurrent && <Badge>{t("manager.schedule.now")}</Badge>}
        </CardTitle>
        <CardAction>
          <span className="text-xs text-muted-foreground tabular-nums">
            {sent} / {shares.length}
          </span>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col divide-y">
        {shares.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {t("manager.payouts.emptyMonth")}
          </p>
        )}
        {shares.map((s) => (
          <div
            key={s.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="font-medium">{s.memberName}</span>
              {s.bankAccount ? (
                <>
                  <span className="text-sm text-muted-foreground">
                    {bankLabel(s.bankAccount, locale)}
                  </span>
                  <IbanCopy iban={s.bankAccount.iban} />
                </>
              ) : (
                !s.payout && (
                  <span className="text-sm text-amber-700 dark:text-amber-400">
                    {t("manager.payouts.noIban")}
                  </span>
                )
              )}
              <span className="text-sm text-muted-foreground tabular-nums">
                {formatMoney(s.payout?.amount ?? amount)}
              </span>
              {s.payout?.note && (
                <span className="text-sm text-muted-foreground">
                  {s.payout.note}
                </span>
              )}
            </div>
            {s.payout ? (
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="secondary"
                  className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                >
                  {t("manager.payouts.sentAt", {
                    date: formatDate(s.payout.sentAt),
                  })}
                </Badge>
                {s.payout.proofPath && (
                  <UploadPreview
                    path={s.payout.proofPath}
                    label={t("manager.payouts.viewProof")}
                  />
                )}
              </div>
            ) : (
              <MarkSentDialog
                share={s}
                description={t("manager.payouts.dialogDescription", {
                  amount: formatMoney(amount),
                  name: s.memberName,
                  month: label,
                })}
              />
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function MarkSentDialog({
  share,
  description,
}: {
  share: CircleShare
  description: string
}) {
  const t = useT()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    form.set("shareId", share.id)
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
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <SendIcon />
          {t("manager.payouts.markSent")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={onSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{t("manager.payouts.dialogTitle")}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`proof-${share.id}`}>
                {t("manager.payouts.proof")}
              </FieldLabel>
              <Input
                id={`proof-${share.id}`}
                name="proof"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`note-${share.id}`}>
                {t("common.note")}
              </FieldLabel>
              <Input id={`note-${share.id}`} name="note" autoComplete="off" />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending && <Spinner />}
              {t("manager.payouts.sent")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** IBAN in groups of four, tap to copy (for the bank app's transfer form). */
function IbanCopy({ iban }: { iban: string }) {
  const t = useT()
  return (
    <button
      type="button"
      className="flex w-fit items-center gap-1.5 font-mono text-sm text-muted-foreground hover:text-foreground"
      dir="ltr"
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
      {iban.replace(/(.{4})(?=.)/g, "$1 ")}
      <CopyIcon className="size-3.5" />
    </button>
  )
}

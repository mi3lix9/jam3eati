import { useRef, useState } from "react"
import { useRouter } from "@tanstack/react-router"
import {
  CameraIcon,
  FileTextIcon,
  MinusIcon,
  PaperclipIcon,
  PlusIcon,
  ReceiptIcon,
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "cn"

import { membershipStatusIcon } from "@/components/membership-status"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import type { PaymentStatus } from "@/db/schema"
import { useFormatDate, useFormatMoney, useFormatMonth, useT } from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import type { MemberCircle, MemberPayout } from "@/server/member/circles"
import { submitPayment } from "@/server/member/circles"
import type { MonthState } from "@/server/domain"

export const monthStateClass: Record<MonthState, string> = {
  paid: "bg-success text-white dark:text-emerald-950",
  deducted: "bg-primary/15 text-primary",
  due: "bg-unpaid text-orange-950",
  overdue: "bg-destructive text-white",
  upcoming: "bg-muted text-muted-foreground",
}

export function MonthStateBadge({
  state,
  className,
}: {
  state: MonthState
  className?: string
}) {
  const t = useT()
  return (
    <Badge className={cn(monthStateClass[state], className)}>
      {t(`month.${state}`)}
    </Badge>
  )
}

const paymentStatusClass: Record<PaymentStatus, string> = {
  pending: "bg-warning/15 text-amber-800 dark:text-warning",
  approved: "bg-success/15 text-emerald-800 dark:text-success",
  rejected: "bg-destructive/10 text-destructive",
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const t = useT()
  return (
    <Badge className={paymentStatusClass[status]}>
      {t(`payment.${status}`)}
    </Badge>
  )
}

export interface Turn {
  calendarMonth: string
  gross: number
  deducted: number
  net: number
}

/**
 * The member's payout this month, when their own contribution is deducted
 * from it (so they have nothing to transfer); null otherwise.
 */
export function currentTurn(circle: MemberCircle): Turn | null {
  if (
    circle.membershipStatus !== "approved" ||
    circle.circleStatus !== "active"
  )
    return null
  const payouts = circle.payouts.filter(
    (p): p is MemberPayout & { calendarMonth: string } =>
      p.month === circle.currentMonth && p.calendarMonth !== null && !p.sentAt
  )
  const deducted = payouts.reduce((sum, p) => sum + p.deducted, 0)
  if (deducted === 0) return null
  const net = payouts.reduce((sum, p) => sum + p.amount, 0)
  return {
    calendarMonth: payouts[0].calendarMonth,
    gross: net + deducted,
    deducted,
    net,
  }
}

/** What the member receives this month and why; see currentTurn. */
export function TurnPanel({ turn }: { turn: Turn }) {
  const t = useT()
  const formatMoney = useFormatMoney()
  const month = useFormatMonth()(turn.calendarMonth)
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-primary/25 bg-primary/8 p-4">
      <div className="flex flex-col gap-0.5">
        <p className="font-bold">{t("member.turn.title")}</p>
        <p className="text-sm text-muted-foreground">
          {t("member.turn.description", { month })}
        </p>
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm tabular-nums">
        <dt className="text-muted-foreground">{t("member.turn.gross")}</dt>
        <dd>{formatMoney(turn.gross)}</dd>
        <dt className="text-muted-foreground">
          {t("member.turn.contribution", { month })}
        </dt>
        <dd>
          <span aria-hidden>−</span> {formatMoney(turn.deducted)}
        </dd>
        <dt className="text-base font-bold">{t("member.turn.net")}</dt>
        <dd className="text-base font-bold">{formatMoney(turn.net)}</dd>
      </dl>
    </div>
  )
}

/** Under the pay button on the member's turn: paying is optional. */
export function TurnPayHint({
  circle,
  turn,
}: {
  circle: MemberCircle
  turn: Turn
}) {
  const t = useT()
  const formatMoney = useFormatMoney()
  const formatMonth = useFormatMonth()
  return (
    <p className="text-center text-xs text-muted-foreground">
      {t(
        circle.pendingCount > 0
          ? "member.turn.pending"
          : "member.turn.fullIfPaid",
        {
          month: formatMonth(turn.calendarMonth),
          amount: formatMoney(turn.gross),
        }
      )}
    </p>
  )
}

/**
 * "Upload transfer receipt" button + dialog; disabled when nothing is left to
 * submit. Starts at the months owed now (overdue + due), at least one.
 */
export function PayDialog({
  circle,
  size = "lg",
  variant = "default",
  label,
  className,
}: {
  circle: MemberCircle
  size?: "default" | "lg"
  variant?: "default" | "secondary"
  /** Button text; defaults to "send the transfer receipt". */
  label?: string
  className?: string
}) {
  const t = useT()
  const router = useRouter()
  const formatMoney = useFormatMoney()
  const [open, setOpen] = useState(false)
  const [months, setMonths] = useState(1)
  const [receipt, setReceipt] = useState<File | null>(null)
  const [pending, setPending] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)

  const max = circle.payableMonths
  const disabled = circle.circleStatus === "draft" || max < 1
  const owed = circle.months.filter(
    (m) => m.state === "overdue" || m.state === "due"
  ).length

  function reset(next: boolean) {
    setOpen(next)
    if (next) {
      setMonths(Math.min(max, Math.max(1, owed)))
      setReceipt(null)
    }
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!receipt) return
    const form = new FormData(event.currentTarget)
    form.set("membershipId", circle.membershipId)
    form.set("months", String(months))
    form.set("receipt", receipt)
    setPending(true)
    try {
      await submitPayment({ data: form })
      toast.success(t("member.pay.success"))
      setOpen(false)
      await router.invalidate()
    } catch (error) {
      toast.error(errorMessage(t, error))
    } finally {
      setPending(false)
    }
  }

  function onPick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (file) setReceipt(file)
    event.target.value = ""
  }

  return (
    <Dialog open={open} onOpenChange={reset}>
      <DialogTrigger asChild>
        <Button
          size={size}
          variant={variant}
          className={className}
          disabled={disabled}
        >
          <ReceiptIcon />
          {label ?? t("member.pay.button")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("member.pay.title")}</DialogTitle>
          <DialogDescription>{circle.circleName}</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit}>
          <FieldGroup className="gap-4">
            <FieldDescription>{t("member.pay.description")}</FieldDescription>
            <Field>
              <FieldLabel>{t("member.pay.months")}</FieldLabel>
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  size="icon-lg"
                  aria-label={t("member.pay.fewer")}
                  disabled={months <= 1}
                  onClick={() => setMonths((m) => Math.max(1, m - 1))}
                >
                  <MinusIcon />
                </Button>
                <output className="flex-1 text-center text-lg font-semibold tabular-nums">
                  {t("member.pay.monthsOption", { count: months })}
                </output>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-lg"
                  aria-label={t("member.pay.more")}
                  disabled={months >= max}
                  onClick={() => setMonths((m) => Math.min(max, m + 1))}
                >
                  <PlusIcon />
                </Button>
              </div>
            </Field>
            <div className="flex items-center justify-between rounded-lg bg-muted px-3 py-2">
              <span className="text-muted-foreground">
                {t("member.pay.amount")}
              </span>
              <span className="text-lg font-semibold tabular-nums">
                {formatMoney(months * circle.monthlyDue)}
              </span>
            </div>
            <Field>
              <FieldLabel>{t("member.pay.receipt")}</FieldLabel>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => fileInput.current?.click()}
                >
                  <PaperclipIcon />
                  {t("member.pay.chooseFile")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => cameraInput.current?.click()}
                >
                  <CameraIcon />
                  {t("member.pay.takePhoto")}
                </Button>
              </div>
              <input
                ref={fileInput}
                type="file"
                accept="image/*,application/pdf"
                className="sr-only"
                tabIndex={-1}
                onChange={onPick}
              />
              <input
                ref={cameraInput}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                tabIndex={-1}
                onChange={onPick}
              />
              <FieldDescription className="truncate" dir="auto">
                {receipt ? receipt.name : t("member.pay.receiptHint")}
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="pay-note">{t("member.pay.note")}</FieldLabel>
              <Input id="pay-note" name="note" maxLength={500} />
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-4">
            <Button type="submit" size="lg" disabled={pending || !receipt}>
              {pending && <Spinner />}
              {t("member.pay.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Where a registration stands, as a coloured panel: awaiting approval,
 * approved but not started yet, or rejected (with the manager's note).
 * Renders nothing for approved members of a running circle.
 */
export function RegistrationStatusPanel({ circle }: { circle: MemberCircle }) {
  const t = useT()
  const formatMonth = useFormatMonth()
  const status = circle.membershipStatus
  if (status === "approved" && circle.circleStatus !== "draft") return null
  const Icon = membershipStatusIcon[status]
  const title =
    status === "pending"
      ? t("member.status.pending.title")
      : status === "rejected"
        ? t("member.status.rejected.title")
        : t("member.status.approvedDraft.title")
  const description =
    status === "pending"
      ? t("member.status.pending.description")
      : status === "rejected"
        ? t("member.status.rejected.description")
        : t("member.status.approvedDraft.description", {
            month: formatMonth(circle.startMonth),
          })
  return (
    <div
      className={cn(
        "flex gap-3 rounded-2xl p-4",
        status === "pending" &&
          "bg-warning/12 text-amber-950 dark:text-amber-100",
        status === "approved" &&
          "bg-success/12 text-emerald-950 dark:text-emerald-100",
        status === "rejected" && "bg-destructive/8 text-foreground"
      )}
    >
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-full [&_svg]:size-5",
          status === "pending" &&
            "bg-warning/25 text-amber-700 dark:text-warning",
          status === "approved" &&
            "bg-success/20 text-emerald-700 dark:text-success",
          status === "rejected" && "bg-destructive/15 text-destructive"
        )}
      >
        <Icon />
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="font-bold">{title}</p>
        <p className="text-sm leading-6 opacity-80">{description}</p>
        {status === "rejected" && circle.reviewNote && (
          <blockquote className="mt-1 rounded-lg border-s-4 border-destructive/50 bg-background/70 px-3 py-2 text-sm">
            <span className="block text-xs text-muted-foreground">
              {t("member.status.reviewNote")}
            </span>
            {circle.reviewNote}
          </blockquote>
        )}
      </div>
    </div>
  )
}

/** The member's slots: payout month, amount, and whether it was received. */
export function PayoutList({ circle }: { circle: MemberCircle }) {
  const t = useT()
  const formatMoney = useFormatMoney()
  const formatMonth = useFormatMonth()
  const formatDate = useFormatDate()
  const waiting =
    circle.membershipStatus !== "approved" || circle.circleStatus === "draft"
  return (
    <ul className="flex flex-col gap-2">
      {circle.payouts.map((p) => (
        <li
          key={p.shareId}
          className="flex items-center justify-between gap-3 rounded-xl bg-muted/50 px-3 py-2.5"
        >
          <div className="flex min-w-0 flex-col">
            <span className="font-semibold">
              {p.calendarMonth
                ? formatMonth(p.calendarMonth)
                : t("member.payout.unassigned")}
            </span>
            {!waiting && (
              <span className="text-xs text-muted-foreground">
                {p.sentAt
                  ? t("member.payout.sentOn", { date: formatDate(p.sentAt) })
                  : t("member.payout.notSent")}
                {p.deducted > 0 &&
                  ` · ${t("member.payout.deducted", { amount: formatMoney(p.deducted) })}`}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="font-semibold tabular-nums">
              {formatMoney(p.amount)}
            </span>
            {p.sentAt && (
              <Badge className="bg-success/15 text-emerald-700 dark:text-success">
                {t("member.payout.sent")}
              </Badge>
            )}
            {p.proofPath && (
              <Button variant="outline" size="sm" className="h-9" asChild>
                <a
                  href={`/api/files/${p.proofPath}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <FileTextIcon />
                  {t("member.payout.proof")}
                </a>
              </Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

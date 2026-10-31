import { useState } from "react"
import { Link, createFileRoute, useRouter } from "@tanstack/react-router"
import { CheckIcon, InboxIcon, XIcon } from "lucide-react"
import { toast } from "sonner"
import { z } from "zod"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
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
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { PaymentStatus } from "@/db/schema"
import { useFormatMoney, useLocale, useT } from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import { calendarMonth } from "@/server/domain"
import type { ReviewPayment } from "@/server/manager/payments"
import {
  approvePayment,
  listPayments,
  rejectPayment,
} from "@/server/manager/payments"

import {
  UploadPreview,
  useFormatDate,
  useFormatShortMonth,
} from "./-components/shared"

export const Route = createFileRoute("/manager/payments")({
  validateSearch: z.object({ circleId: z.string().optional() }),
  loader: () => listPayments(),
  component: PaymentsPage,
})

const STATUS_BADGE: Record<
  PaymentStatus,
  "secondary" | "default" | "destructive"
> = {
  pending: "secondary",
  approved: "default",
  rejected: "destructive",
}

function PaymentsPage() {
  const t = useT()
  const queue = Route.useLoaderData()
  const { circleId } = Route.useSearch()
  const [filter, setFilter] = useState<"all" | "approved" | "rejected">("all")
  const inCircle = (p: ReviewPayment) => !circleId || p.circleId === circleId
  const pending = queue.pending.filter(inCircle)
  const reviewed = queue.reviewed.filter(
    (p) => inCircle(p) && (filter === "all" || p.status === filter)
  )
  const circleName = [...queue.pending, ...queue.reviewed].find(
    (p) => p.circleId === circleId
  )?.circleName

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("manager.payments.title")}</h1>
      {circleId && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {circleName && (
            <Badge variant="outline">
              {t("manager.payments.circleFilter", { name: circleName })}
            </Badge>
          )}
          <Button variant="link" size="sm" asChild>
            <Link to="/manager/payments">
              {t("manager.payments.clearFilter")}
            </Link>
          </Button>
        </div>
      )}
      <Tabs defaultValue="pending">
        <TabsList>
          <TabsTrigger value="pending">
            {t("manager.payments.pendingTab")}
            {pending.length > 0 && <Badge>{pending.length}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="history">
            {t("manager.payments.historyTab")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="pending" className="flex flex-col gap-3">
          {pending.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <InboxIcon />
                </EmptyMedia>
                <EmptyTitle>{t("manager.payments.emptyTitle")}</EmptyTitle>
                <EmptyDescription>
                  {t("manager.payments.emptyDescription")}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            pending.map((p) => <PendingCard key={p.id} payment={p} />)
          )}
        </TabsContent>
        <TabsContent value="history" className="flex flex-col gap-3">
          <Select
            value={filter}
            onValueChange={(v) => setFilter(v as typeof filter)}
          >
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value="all">
                {t("manager.payments.filterAll")}
              </SelectItem>
              <SelectItem value="approved">{t("payment.approved")}</SelectItem>
              <SelectItem value="rejected">{t("payment.rejected")}</SelectItem>
            </SelectContent>
          </Select>
          {reviewed.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t("manager.payments.historyEmpty")}
            </p>
          ) : (
            reviewed.map((p) => <ReviewedCard key={p.id} payment={p} />)
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}

function PaymentHeader({ payment }: { payment: ReviewPayment }) {
  const t = useT()
  const formatMoney = useFormatMoney()
  return (
    <CardHeader>
      <CardTitle>{payment.memberName}</CardTitle>
      <CardDescription>
        {payment.circleName}
        {payment.memberPhone && (
          <>
            {" · "}
            <span dir="ltr">{payment.memberPhone}</span>
          </>
        )}
      </CardDescription>
      <CardAction className="text-end">
        <div className="text-lg font-semibold tabular-nums">
          {formatMoney(payment.amount)}
        </div>
        <div className="text-xs text-muted-foreground">
          {t("manager.payments.monthlyDue", {
            amount: formatMoney(payment.monthlyDue),
          })}
        </div>
      </CardAction>
    </CardHeader>
  )
}

function PendingCard({ payment }: { payment: ReviewPayment }) {
  const t = useT()
  const router = useRouter()
  const formatDate = useFormatDate()
  const [approving, setApproving] = useState(false)
  const multiple =
    payment.monthlyDue > 0 &&
    payment.amount > 0 &&
    payment.amount % payment.monthlyDue === 0

  async function approve() {
    setApproving(true)
    try {
      await approvePayment({ data: { paymentId: payment.id } })
      toast.success(t("manager.payments.approved"))
      await router.invalidate()
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setApproving(false)
    }
  }

  return (
    <Card>
      <PaymentHeader payment={payment} />
      <CardContent className="flex flex-col gap-3">
        <div className="flex gap-3">
          <UploadPreview
            path={payment.receiptPath}
            label={t("manager.payments.receipt")}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
            <span className="text-muted-foreground">
              {t("manager.payments.submitted", {
                date: formatDate(payment.submittedAt),
              })}
            </span>
            {multiple ? (
              <span>
                {t("manager.payments.coversMonths", {
                  count: payment.amount / payment.monthlyDue,
                })}
              </span>
            ) : (
              <Alert variant="destructive" className="py-2">
                <AlertDescription>
                  {t("manager.payments.notMultiple")}
                </AlertDescription>
              </Alert>
            )}
            {payment.note && (
              <p>
                <span className="text-muted-foreground">
                  {t("manager.payments.memberNote")}:{" "}
                </span>
                {payment.note}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <RejectDialog payment={payment} />
          <Button onClick={approve} disabled={approving || !multiple}>
            {approving ? <Spinner /> : <CheckIcon />}
            {t("manager.payments.approve")}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function ReviewedCard({ payment }: { payment: ReviewPayment }) {
  const t = useT()
  const formatDate = useFormatDate()
  const formatShortMonth = useFormatShortMonth()
  const separator = useLocale() === "ar" ? "، " : ", "
  return (
    <Card size="sm">
      <PaymentHeader payment={payment} />
      <CardContent className="flex gap-3">
        <UploadPreview
          path={payment.receiptPath}
          label={t("manager.payments.receipt")}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={STATUS_BADGE[payment.status]}>
              {t(`payment.${payment.status}`)}
            </Badge>
            {payment.reviewedAt && (
              <span className="text-muted-foreground">
                {t("manager.payments.reviewed", {
                  date: formatDate(payment.reviewedAt),
                })}
              </span>
            )}
          </div>
          {payment.months.length > 0 && (
            <span>
              {t("manager.payments.allocated", {
                months: payment.months
                  .map((m) =>
                    formatShortMonth(calendarMonth(payment.circleStartMonth, m))
                  )
                  .join(separator),
              })}
            </span>
          )}
          {payment.note && (
            <p>
              <span className="text-muted-foreground">
                {t("manager.payments.memberNote")}:{" "}
              </span>
              {payment.note}
            </p>
          )}
          {payment.reviewNote && (
            <p>
              <span className="text-muted-foreground">
                {t("manager.payments.rejectReason")}:{" "}
              </span>
              {payment.reviewNote}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function RejectDialog({ payment }: { payment: ReviewPayment }) {
  const t = useT()
  const router = useRouter()
  const formatMoney = useFormatMoney()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setPending(true)
    try {
      await rejectPayment({
        data: { paymentId: payment.id, note: String(form.get("note")) },
      })
      toast.success(t("manager.payments.rejected"))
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
        <Button variant="destructive">
          <XIcon />
          {t("manager.payments.reject")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={onSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{t("manager.payments.rejectTitle")}</DialogTitle>
            <DialogDescription>
              {payment.memberName} · {formatMoney(payment.amount)}
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`reject-${payment.id}`}>
                {t("manager.payments.rejectReason")}
              </FieldLabel>
              <Input
                id={`reject-${payment.id}`}
                name="note"
                required
                autoComplete="off"
              />
              <p className="text-xs text-muted-foreground">
                {t("manager.payments.rejectHint")}
              </p>
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="submit" variant="destructive" disabled={pending}>
              {pending && <Spinner />}
              {t("manager.payments.reject")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

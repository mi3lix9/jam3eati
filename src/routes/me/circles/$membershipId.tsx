import { Link, createFileRoute } from "@tanstack/react-router"
import type { ErrorComponentProps } from "@tanstack/react-router"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  PartyPopperIcon,
  PencilIcon,
  ReceiptIcon,
} from "lucide-react"
import { cn } from "cn"
import { z } from "zod"

import { MembershipStatusBadge } from "@/components/membership-status"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  useCount,
  useFormatDate,
  useFormatMoney,
  useFormatMonth,
  useLocale,
  useT,
} from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import { getMyCircle } from "@/server/member/circles"
import { calendarMonth } from "@/server/domain"

import {
  MonthStateBadge,
  PayDialog,
  PaymentStatusBadge,
  PayoutList,
  RegistrationStatusPanel,
  TurnPanel,
  TurnPayHint,
  currentTurn,
} from "../-components/member-ui"

export const Route = createFileRoute("/me/circles/$membershipId")({
  /** welcome: just registered from an invite link. */
  validateSearch: z.object({ welcome: z.boolean().optional() }),
  loader: ({ params }) =>
    getMyCircle({ data: { membershipId: params.membershipId } }),
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? `${loaderData.circleName} · جمعيتي` : "جمعيتي" },
    ],
  }),
  component: CircleDetail,
  pendingComponent: DetailSkeleton,
  errorComponent: CircleError,
})

function BackLink() {
  const t = useT()
  const locale = useLocale()
  const BackIcon = locale === "ar" ? ArrowRightIcon : ArrowLeftIcon
  return (
    <Button variant="ghost" className="-ms-2 h-10 self-start" asChild>
      <Link to="/me">
        <BackIcon />
        {t("member.title")}
      </Link>
    </Button>
  )
}

function CircleError({ error }: ErrorComponentProps) {
  const t = useT()
  return (
    <div className="flex flex-col gap-4">
      <BackLink />
      <Alert variant="destructive">
        <AlertDescription>{errorMessage(t, error)}</AlertDescription>
      </Alert>
    </div>
  )
}

function DetailSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-8 w-32" />
      <Skeleton className="h-24 rounded-2xl" />
      <Skeleton className="h-48 rounded-2xl" />
    </div>
  )
}

function CircleDetail() {
  const t = useT()
  const locale = useLocale()
  const count = useCount()
  const formatMoney = useFormatMoney()
  const formatMonth = useFormatMonth()
  const formatDate = useFormatDate()
  const circle = Route.useLoaderData()
  const { welcome } = Route.useSearch()
  const running =
    circle.membershipStatus === "approved" && circle.circleStatus !== "draft"
  const turn = currentTurn(circle)
  const editable =
    circle.circleStatus === "draft" &&
    circle.registrationOpen &&
    circle.membershipStatus !== "rejected"

  return (
    <div className="flex flex-col gap-4">
      <BackLink />

      {welcome && circle.membershipStatus === "pending" && (
        <div className="flex flex-col items-center gap-2 rounded-3xl bg-gradient-to-br from-teal-700 to-teal-900 p-6 text-center text-white dark:from-teal-800 dark:to-teal-950">
          <span className="flex size-14 items-center justify-center rounded-full bg-white/15 [&_svg]:size-7">
            <PartyPopperIcon />
          </span>
          <h1 className="text-xl font-bold">{t("member.welcome.title")}</h1>
          <p className="text-sm leading-6 text-white/80">
            {t("member.welcome.description")}
          </p>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-2xl font-bold">{circle.circleName}</h2>
          {running ? (
            circle.circleStatus === "completed" && (
              <Badge variant="secondary">{t("member.circle.completed")}</Badge>
            )
          ) : (
            <MembershipStatusBadge status={circle.membershipStatus} />
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {t("member.circle.summary", {
            amount: formatMoney(circle.baseAmount),
            months: count("month", circle.durationMonths),
          })}
        </p>
      </div>

      <RegistrationStatusPanel circle={circle} />

      {turn && <TurnPanel turn={turn} />}

      {editable && circle.membershipStatus === "rejected" && (
        <Button className="h-12 w-full rounded-xl text-base" asChild>
          <Link
            to="/me/circles/$membershipId/edit"
            params={{ membershipId: circle.membershipId }}
          >
            <PencilIcon />
            {t("member.reapply.button")}
          </Link>
        </Button>
      )}

      {circle.membershipStatus !== "rejected" && (
        <dl className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-0.5 rounded-xl border bg-card p-3">
            <dt className="text-xs text-muted-foreground">
              {t("member.circle.shareCount")}
            </dt>
            <dd className="text-lg font-bold tabular-nums">
              {count("slot", circle.shareCount)}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5 rounded-xl border bg-card p-3">
            <dt className="text-xs text-muted-foreground">
              {t("member.circle.monthlyDue")}
            </dt>
            <dd className="text-lg font-bold tabular-nums">
              {formatMoney(circle.monthlyDue)}
            </dd>
          </div>
        </dl>
      )}

      {running && (
        <div className="flex flex-col gap-1.5">
          <PayDialog
            circle={circle}
            variant={turn ? "secondary" : "default"}
            className="h-12 w-full rounded-xl text-base"
          />
          {turn && <TurnPayHint circle={circle} turn={turn} />}
        </div>
      )}

      {circle.payouts.length > 0 && (
        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle className="font-bold">
              {t(
                running ? "member.payout.title" : "member.circle.requestedSlots"
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <PayoutList circle={circle} />
            {editable && (
              <Button variant="outline" className="h-11 w-full" asChild>
                <Link
                  to="/me/circles/$membershipId/edit"
                  params={{ membershipId: circle.membershipId }}
                >
                  <PencilIcon />
                  {t("member.edit.button")}
                </Link>
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {running && (
        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle className="font-bold">
              {t("member.circle.months")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {circle.months.map((m) => (
                <li
                  key={m.month}
                  className={cn(
                    "flex min-h-12 items-center justify-between gap-2 py-2 first:pt-0 last:pb-0",
                    m.month === circle.currentMonth && "font-semibold"
                  )}
                >
                  <div className="flex flex-col">
                    <span>{formatMonth(m.calendarMonth)}</span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {t("member.circle.monthNumber", { month: m.month })}
                      {m.paid > 0 &&
                        ` · ${t("member.circle.paidAmount", { amount: formatMoney(m.paid) })}`}
                    </span>
                  </div>
                  <MonthStateBadge state={m.state} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {running && (
        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle className="font-bold">
              {t("member.payments.title")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {circle.payments.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t("member.payments.empty")}
              </p>
            ) : (
              <ul className="divide-y">
                {circle.payments.map((p) => (
                  <li
                    key={p.id}
                    className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold tabular-nums">
                        {formatMoney(p.amount)}
                      </span>
                      <PaymentStatusBadge status={p.status} />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>{formatDate(p.submittedAt)}</span>
                      <a
                        href={`/api/files/${p.receiptPath}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-8 items-center gap-1 text-primary underline-offset-4 hover:underline"
                      >
                        <ReceiptIcon className="size-3.5" />
                        {t("member.payments.receipt")}
                      </a>
                    </div>
                    {p.months.length > 0 && (
                      <p className="text-xs text-muted-foreground">
                        {t("member.payments.covers", {
                          months: p.months
                            .map((m) =>
                              formatMonth(calendarMonth(circle.startMonth, m))
                            )
                            .join(locale === "ar" ? "، " : ", "),
                        })}
                      </p>
                    )}
                    {p.note && <p className="text-xs">{p.note}</p>}
                    {p.status === "rejected" && p.reviewNote && (
                      <p className="text-xs text-destructive">
                        {t("member.payments.reviewNote", {
                          note: p.reviewNote,
                        })}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}

import { Link, createFileRoute } from "@tanstack/react-router"
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PencilIcon,
  WalletIcon,
} from "lucide-react"
import { cn } from "cn"

import { MembershipStatusBadge } from "@/components/membership-status"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import {
  useCount,
  useFormatDayMonth,
  useFormatMoney,
  useFormatMonth,
  useLocale,
  useT,
} from "@/i18n"
import type { MemberCircle } from "@/server/member/circles"
import { getMyCircles } from "@/server/member/circles"
import { calendarMonth, collectionWindow } from "@/server/domain"

import {
  MonthStateBadge,
  MonthStrip,
  PayDialog,
  PayoutList,
  RegistrationStatusPanel,
} from "./-components/member-ui"

export const Route = createFileRoute("/me/")({
  loader: () => getMyCircles(),
  head: () => ({ meta: [{ title: "جمعياتي · جمعيتي" }] }),
  component: MemberHome,
  pendingComponent: MemberHomeSkeleton,
})

function MemberHome() {
  const t = useT()
  const circles = Route.useLoaderData()
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{t("member.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("member.subtitle")}</p>
      </div>
      {circles.length === 0 ? (
        <Empty className="rounded-2xl border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <WalletIcon />
            </EmptyMedia>
            <EmptyTitle>{t("member.empty.title")}</EmptyTitle>
            <EmptyDescription>{t("member.empty.description")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        circles.map((c) => <CircleCard key={c.membershipId} circle={c} />)
      )}
    </div>
  )
}

function MemberHomeSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-72 rounded-2xl" />
      <Skeleton className="h-56 rounded-2xl" />
    </div>
  )
}

function CircleCard({ circle }: { circle: MemberCircle }) {
  const t = useT()
  const locale = useLocale()
  const count = useCount()
  const formatMoney = useFormatMoney()
  const DetailsIcon = locale === "ar" ? ChevronLeftIcon : ChevronRightIcon
  const running =
    circle.membershipStatus === "approved" && circle.circleStatus !== "draft"
  const rejected = circle.membershipStatus === "rejected"

  return (
    <Card className={cn("gap-4 rounded-2xl", rejected && "opacity-90")}>
      <CardHeader className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <CardTitle className="text-lg font-bold">
            {circle.circleName}
          </CardTitle>
          <span className="text-sm text-muted-foreground">
            {t("member.circle.summary", {
              amount: formatMoney(circle.baseAmount),
              months: count("month", circle.durationMonths),
            })}
          </span>
        </div>
        {running ? (
          circle.circleStatus === "completed" && (
            <Badge variant="secondary">{t("member.circle.completed")}</Badge>
          )
        ) : (
          <MembershipStatusBadge status={circle.membershipStatus} />
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <RegistrationStatusPanel circle={circle} />
        {running && <ThisMonth circle={circle} />}

        {!rejected && (
          <>
            <dl className="grid grid-cols-2 gap-2.5">
              <Stat
                label={t("member.circle.shareCount")}
                value={count("slot", circle.shareCount)}
              />
              <Stat
                label={t("member.circle.monthlyDue")}
                value={formatMoney(circle.monthlyDue)}
              />
            </dl>

            {(circle.overdueCount > 0 || circle.pendingCount > 0) && (
              <div className="flex flex-wrap gap-2">
                {circle.overdueCount > 0 && (
                  <Badge variant="destructive" className="h-6 px-2.5">
                    {t("member.circle.overdueCount", {
                      count: circle.overdueCount,
                    })}
                  </Badge>
                )}
                {circle.pendingCount > 0 && (
                  <Badge className="h-6 bg-warning/15 px-2.5 text-amber-800 dark:text-warning">
                    {t("member.circle.pendingCount", {
                      count: circle.pendingCount,
                    })}
                  </Badge>
                )}
              </div>
            )}

            {circle.payouts.length > 0 && (
              <section className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold text-muted-foreground">
                  {t(
                    running
                      ? "member.payout.title"
                      : "member.circle.requestedSlots"
                  )}
                </h3>
                <PayoutList circle={circle} />
              </section>
            )}

            {running && (
              <MonthStrip
                months={circle.months}
                currentMonth={circle.currentMonth}
              />
            )}
          </>
        )}
      </CardContent>
      <CardFooter className="flex-col gap-2 border-t pt-4 pb-4">
        {running && (
          <>
            <PayDialog
              circle={circle}
              className="h-12 w-full rounded-xl text-base"
            />
            {circle.payableMonths < 1 && circle.monthlyDue > 0 && (
              <p className="text-xs text-muted-foreground">
                {t("member.pay.nothingDue")}
              </p>
            )}
          </>
        )}
        {circle.circleStatus === "draft" && circle.registrationOpen && (
          <Button
            variant={rejected ? "default" : "outline"}
            className="h-11 w-full"
            asChild
          >
            <Link
              to="/me/circles/$membershipId/edit"
              params={{ membershipId: circle.membershipId }}
            >
              <PencilIcon />
              {t(rejected ? "member.reapply.button" : "member.edit.button")}
            </Link>
          </Button>
        )}
        <Button variant="ghost" className="h-11 w-full" asChild>
          <Link
            to="/me/circles/$membershipId"
            params={{ membershipId: circle.membershipId }}
          >
            {t("member.circle.details")}
            <DetailsIcon />
          </Link>
        </Button>
      </CardFooter>
    </Card>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl bg-muted/50 p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-bold tabular-nums">{value}</dd>
    </div>
  )
}

/** The installment being collected, with its 27th → 5th payment window. */
function ThisMonth({ circle }: { circle: MemberCircle }) {
  const t = useT()
  const formatMonth = useFormatMonth()
  const formatDayMonth = useFormatDayMonth()
  if (circle.currentMonth < 1 || circle.currentMonth > circle.months.length) {
    const label =
      circle.currentMonth < 1
        ? t("member.circle.startsIn", {
            month: formatMonth(calendarMonth(circle.startMonth, 1)),
          })
        : circle.overdueCount === 0
          ? t("member.circle.allPaid")
          : t("member.circle.ended")
    return <div className="rounded-xl bg-muted/50 p-3 font-medium">{label}</div>
  }

  const current = circle.months[circle.currentMonth - 1]
  const dates = collectionWindow(current.calendarMonth)
  const next = circle.months.at(circle.currentMonth)

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/50 p-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-xs text-muted-foreground">
          {t("member.circle.thisMonth")}
        </span>
        <span className="font-semibold">
          {formatMonth(current.calendarMonth)}
        </span>
        <span
          className={cn(
            "text-xs text-muted-foreground",
            current.state === "overdue" && "text-destructive"
          )}
        >
          {circle.collectionOpen
            ? t("collection.window", {
                opens: formatDayMonth(dates.opens),
                closes: formatDayMonth(dates.closes),
              })
            : current.state === "overdue"
              ? t("collection.closed", {
                  date: formatDayMonth(dates.closes),
                })
              : next &&
                t("collection.next", {
                  date: formatDayMonth(
                    collectionWindow(next.calendarMonth).opens
                  ),
                })}
        </span>
      </div>
      <MonthStateBadge state={current.state} className="h-7 px-3 text-sm" />
    </div>
  )
}

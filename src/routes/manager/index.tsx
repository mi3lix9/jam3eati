import { Link, createFileRoute } from "@tanstack/react-router"
import {
  BellRingIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  LayoutGridIcon,
  PlusIcon,
} from "lucide-react"
import { cn } from "cn"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import {
  useCount,
  useFormatMoney,
  useFormatMonth,
  useLocale,
  useT,
} from "@/i18n"
import { calendarMonth } from "@/server/domain"
import type { CircleSummary } from "@/server/manager/circles"
import { listCircles } from "@/server/manager/circles"

import { CircleStatusBadge, SlotFillBar } from "./-components/shared"

export const Route = createFileRoute("/manager/")({
  loader: () => listCircles(),
  head: () => ({ meta: [{ title: "الجمعيات · جمعيتي" }] }),
  component: CirclesPage,
  pendingComponent: CirclesSkeleton,
})

function CirclesPage() {
  const t = useT()
  const locale = useLocale()
  const circles = Route.useLoaderData()
  const waiting = circles.filter((c) => c.pendingRegistrations > 0)
  const waitingTotal = waiting.reduce((n, c) => n + c.pendingRegistrations, 0)
  const NextIcon = locale === "ar" ? ChevronLeftIcon : ChevronRightIcon

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold">{t("manager.circles.title")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("manager.circles.subtitle")}
          </p>
        </div>
        <Button className="hidden h-11 rounded-xl px-4 sm:inline-flex" asChild>
          <Link to="/manager/circles/new">
            <PlusIcon />
            {t("manager.circles.new")}
          </Link>
        </Button>
      </div>

      {waiting.length > 0 && (
        <Link
          to="/manager/circles/$circleId"
          params={{ circleId: waiting[0].id }}
          search={{ tab: "registrations" }}
          className="flex min-h-14 items-center gap-3 rounded-2xl bg-warning/12 px-4 py-3 transition-colors hover:bg-warning/20"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-warning/25 text-amber-800 dark:text-warning">
            <BellRingIcon className="size-5" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold">
              {t("manager.circles.waitingTitle", { count: waitingTotal })}
            </span>
            <span className="truncate text-sm text-muted-foreground">
              {waiting.map((c) => c.name).join(locale === "ar" ? "، " : ", ")}
            </span>
          </span>
          <NextIcon className="size-5 shrink-0 text-muted-foreground" />
        </Link>
      )}

      {circles.length === 0 ? (
        <Empty className="rounded-2xl border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LayoutGridIcon />
            </EmptyMedia>
            <EmptyTitle>{t("manager.circles.emptyTitle")}</EmptyTitle>
            <EmptyDescription>
              {t("manager.circles.emptyDescription")}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button className="h-11 rounded-xl px-5" asChild>
              <Link to="/manager/circles/new">
                <PlusIcon />
                {t("manager.circles.new")}
              </Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {circles.map((c) => (
            <CircleCard key={c.id} circle={c} />
          ))}
        </div>
      )}

      {/* Phones: the main action floats above the tab bar. */}
      <Button
        className="fixed end-4 bottom-20 z-30 h-14 rounded-2xl px-5 text-base shadow-lg sm:hidden"
        asChild
      >
        <Link to="/manager/circles/new">
          <PlusIcon className="size-5" />
          {t("manager.circles.new")}
        </Link>
      </Button>
    </div>
  )
}

function CirclesSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <Skeleton className="h-8 w-40" />
      <div className="grid gap-3 md:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-48 rounded-2xl" />
        ))}
      </div>
    </div>
  )
}

function CircleCard({ circle }: { circle: CircleSummary }) {
  const t = useT()
  const count = useCount()
  const formatMoney = useFormatMoney()
  const formatMonth = useFormatMonth()
  const draft = circle.status === "draft"
  const timing =
    circle.currentMonth < 1
      ? t("manager.circles.startsIn", { month: formatMonth(circle.startMonth) })
      : circle.currentMonth > circle.durationMonths
        ? t("manager.circles.ended")
        : t("manager.circles.monthOf", {
            month: formatMonth(
              calendarMonth(circle.startMonth, circle.currentMonth)
            ),
            index: circle.currentMonth,
            total: circle.durationMonths,
          })

  return (
    <Link
      to="/manager/circles/$circleId"
      params={{ circleId: circle.id }}
      className="flex flex-col gap-4 rounded-2xl border bg-card p-4 transition-colors outline-none hover:border-primary/40 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="truncate text-lg font-bold">{circle.name}</h2>
          <p className="text-sm text-muted-foreground">
            {t("manager.circles.summary", {
              amount: formatMoney(circle.baseAmount),
              months: count("month", circle.durationMonths),
            })}
          </p>
        </div>
        <CircleStatusBadge status={circle.status} />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <span className="text-muted-foreground">
            {t("manager.circles.filled")}
          </span>
          <span dir="ltr" className="font-semibold tabular-nums">
            {circle.totalShares} / {circle.capacity}
          </span>
        </div>
        <SlotFillBar
          approved={circle.approvedSlots}
          pending={circle.pendingSlots}
          capacity={circle.capacity}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {draft && (
          <span
            className={cn(
              "inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium",
              circle.registrationOpen
                ? "bg-success/12 text-emerald-800 dark:text-success"
                : "bg-muted text-muted-foreground"
            )}
          >
            <span
              className={cn(
                "size-1.5 rounded-full",
                circle.registrationOpen ? "bg-success" : "bg-muted-foreground"
              )}
            />
            {t(
              circle.registrationOpen
                ? "manager.share.open"
                : "manager.share.closed"
            )}
          </span>
        )}
        {circle.pendingRegistrations > 0 && (
          <Badge className="h-6 bg-warning/15 px-2.5 text-amber-800 dark:text-warning">
            {t("manager.circles.pendingRegistrations", {
              count: circle.pendingRegistrations,
            })}
          </Badge>
        )}
        {circle.pendingPayments > 0 && (
          <Badge className="h-6 px-2.5">
            {t("manager.circles.pendingPayments", {
              count: circle.pendingPayments,
            })}
          </Badge>
        )}
        <span className="ms-auto text-xs text-muted-foreground">{timing}</span>
      </div>
    </Link>
  )
}

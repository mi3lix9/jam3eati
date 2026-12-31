import { Link, createFileRoute, useNavigate } from "@tanstack/react-router"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ReceiptIcon,
  Settings2Icon,
} from "lucide-react"
import { z } from "zod"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  useCount,
  useFormatDayMonth,
  useFormatMoney,
  useFormatMonth,
  useLocale,
  useT,
} from "@/i18n"
import { getAppOrigin } from "@/lib/origin"
import { calendarMonth, collectionWindow } from "@/server/domain"
import type { CircleDetail } from "@/server/manager/circles"
import { getCircle, listRegistrations } from "@/server/manager/circles"

import { BoardTab } from "../-components/board-tab"
import { CircleOverviewPanel } from "../-components/overview"
import { PayoutStage } from "../-components/payout-stage"
import { PayoutsTab } from "../-components/payouts-tab"
import { RegistrationsTab } from "../-components/registrations-tab"
import { ShareLinkCard } from "../-components/share-link"
import { CircleStatusBadge } from "../-components/shared"
import { SlotsTab } from "../-components/slots-tab"

const TABS = ["registrations", "slots", "board", "payouts"] as const
/** ?tab=overview: the overview, even when the circle opens on its payouts. */
const VIEWS = [...TABS, "overview"] as const
type Tab = (typeof TABS)[number]

export const Route = createFileRoute("/manager/circles/$circleId")({
  validateSearch: z.object({ tab: z.enum(VIEWS).optional() }),
  loader: async ({ params }) => {
    const [detail, registrations, origin] = await Promise.all([
      getCircle({ data: { circleId: params.circleId } }),
      listRegistrations({ data: { circleId: params.circleId } }),
      getAppOrigin(),
    ])
    return { detail, registrations, origin }
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData
          ? `${loaderData.detail.circle.name} · جمعيتي`
          : "جمعيتي",
      },
    ],
  }),
  component: CirclePage,
  pendingComponent: CircleSkeleton,
})

function CircleSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-8 w-32" />
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-24 rounded-2xl" />
      <Skeleton className="h-11 rounded-xl" />
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  )
}

function CirclePage() {
  const t = useT()
  const locale = useLocale()
  const count = useCount()
  const formatMoney = useFormatMoney()
  const formatMonth = useFormatMonth()
  const formatDayMonth = useFormatDayMonth()
  const navigate = useNavigate({ from: Route.fullPath })
  const { detail, registrations, origin } = Route.useLoaderData()
  const search = Route.useSearch()
  const { circle, currentMonth, collectionOpen, calculator } = detail
  const BackIcon = locale === "ar" ? ArrowRightIcon : ArrowLeftIcon
  const draft = circle.status === "draft"
  // Once everyone who owes this month paid, a running circle opens on the
  // payouts to send; before that on its overview. ?tab= opens the rest.
  if (!search.tab && detail.stage !== "collecting") {
    return (
      <div className="flex flex-col gap-4">
        <Button variant="ghost" className="-ms-2 h-10 self-start" asChild>
          <Link to="/manager">
            <BackIcon />
            {t("manager.circles.title")}
          </Link>
        </Button>
        <PayoutStage detail={detail} />
      </div>
    )
  }
  if (!draft && (!search.tab || search.tab === "overview"))
    return <OverviewPage detail={detail} />
  const tab: Tab =
    search.tab && search.tab !== "overview" ? search.tab : "registrations"
  const pendingRegistrations = registrations.filter(
    (r) => r.status === "pending"
  ).length
  const inRange = currentMonth >= 1 && currentMonth <= circle.durationMonths
  const current = calendarMonth(circle.startMonth, currentMonth)
  const collection = collectionWindow(current)
  // Payment tracking is about members who are in; rejected ones only clutter it.
  const activeDetail = {
    ...detail,
    members: detail.members.filter((m) => m.status === "approved"),
  }

  const stats = [
    {
      label: t("manager.detail.filled"),
      value: `${detail.totalShares} / ${circle.capacity}`,
    },
    {
      label: t("manager.calc.payoutPerSlot"),
      value: formatMoney(calculator.payoutPerSlot),
    },
    {
      label: t("manager.calc.monthlyCollection"),
      value: formatMoney(calculator.monthlyCollection),
    },
    {
      label: t("manager.detail.period"),
      value: `${formatMonth(circle.startMonth)} ${locale === "ar" ? "←" : "→"} ${formatMonth(calculator.endMonth)}`,
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      <Button variant="ghost" className="-ms-2 h-10 self-start" asChild>
        {draft ? (
          <Link to="/manager">
            <BackIcon />
            {t("manager.circles.title")}
          </Link>
        ) : (
          <Link
            to="/manager/circles/$circleId"
            params={{ circleId: circle.id }}
          >
            <BackIcon />
            {circle.name}
          </Link>
        )}
      </Button>

      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold">{circle.name}</h1>
          <CircleStatusBadge status={circle.status} />
        </div>
        <p className="text-sm text-muted-foreground">
          {t("manager.circles.summary", {
            amount: formatMoney(circle.baseAmount),
            months: count("month", circle.durationMonths),
          })}
          {circle.slotsPerMonth > 1 &&
            ` · ${t("manager.detail.perMonth", { slots: count("slot", circle.slotsPerMonth) })}`}
          {circle.maxSlotsPerPerson !== null &&
            ` · ${t("manager.detail.maxPerPerson", { max: circle.maxSlotsPerPerson })}`}
          {!draft &&
            inRange &&
            ` · ${t("manager.circle.currentMonth", {
              month: formatMonth(current),
            })} · ${
              collectionOpen
                ? t("collection.window", {
                    opens: formatDayMonth(collection.opens),
                    closes: formatDayMonth(collection.closes),
                  })
                : t("collection.closed", {
                    date: formatDayMonth(collection.closes),
                  })
            }`}
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {stats.map((s) => (
          <div
            key={s.label}
            className="flex flex-col gap-0.5 rounded-xl border bg-card p-3"
          >
            <dt className="text-xs text-muted-foreground">{s.label}</dt>
            <dd className="leading-snug font-bold tabular-nums">
              <bdi>{s.value}</bdi>
            </dd>
          </div>
        ))}
      </dl>

      {draft ? (
        <ShareLinkCard circle={circle} origin={origin} />
      ) : (
        <Button
          variant="outline"
          className="h-11 self-start rounded-xl"
          asChild
        >
          <Link to="/manager/payments" search={{ circleId: circle.id }}>
            <ReceiptIcon />
            {t("manager.circle.reviewPayments")}
            {detail.pendingPayments > 0 && (
              <Badge>{detail.pendingPayments}</Badge>
            )}
          </Link>
        </Button>
      )}

      <Tabs
        value={tab}
        onValueChange={(value) =>
          navigate({
            search: { tab: value as Tab },
            replace: true,
            resetScroll: false,
          })
        }
        className="gap-4"
      >
        <TabsList className="h-12! w-full justify-start overflow-x-auto rounded-xl bg-muted p-1 md:w-fit">
          <TabsTrigger value="registrations" className="h-10 rounded-lg px-2.5">
            {t("manager.tabs.registrations")}
            {pendingRegistrations > 0 && (
              <span className="min-w-5 rounded-full bg-warning px-1.5 text-xs leading-5 text-amber-950 tabular-nums">
                {pendingRegistrations}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="slots" className="h-10 rounded-lg px-2.5">
            {t("manager.tabs.slots")}
          </TabsTrigger>
          {/* The members × months table needs width; phones use the overview. */}
          <TabsTrigger
            value="board"
            className="hidden h-10 rounded-lg px-2.5 md:inline-flex"
          >
            {t("manager.tabs.board")}
          </TabsTrigger>
          <TabsTrigger value="payouts" className="h-10 rounded-lg px-2.5">
            {t("manager.tabs.payouts")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="registrations">
          <RegistrationsTab detail={detail} registrations={registrations} />
        </TabsContent>
        <TabsContent value="slots">
          <SlotsTab detail={detail} />
        </TabsContent>
        <TabsContent value="board">
          <BoardTab detail={activeDetail} />
        </TabsContent>
        <TabsContent value="payouts">
          <PayoutsTab detail={detail} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

/** Main page of an active or completed circle. */
function OverviewPage({ detail }: { detail: CircleDetail }) {
  const t = useT()
  const locale = useLocale()
  const { circle } = detail
  const BackIcon = locale === "ar" ? ArrowRightIcon : ArrowLeftIcon
  const NextIcon = locale === "ar" ? ChevronLeftIcon : ChevronRightIcon
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          className="-ms-2 size-11 shrink-0"
          asChild
        >
          <Link to="/manager" aria-label={t("manager.circles.title")}>
            <BackIcon className="size-5" />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 text-xl font-bold break-words">
          {circle.name}
        </h1>
        {circle.status === "completed" && (
          <CircleStatusBadge status={circle.status} />
        )}
        <Button
          variant="ghost"
          size="icon"
          className="-me-2 size-11 shrink-0"
          asChild
        >
          <Link
            to="/manager/circles/$circleId"
            params={{ circleId: circle.id }}
            search={{ tab: "slots" }}
            aria-label={t("manager.overview.more")}
          >
            <Settings2Icon className="size-5" />
          </Link>
        </Button>
      </div>
      <CircleOverviewPanel detail={detail} />
      <Link
        to="/manager/circles/$circleId"
        params={{ circleId: circle.id }}
        search={{ tab: "slots" }}
        className="flex min-h-11 items-center justify-between gap-2 rounded-lg text-muted-foreground hover:text-foreground"
      >
        {t("manager.overview.more")}
        <NextIcon className="size-5 shrink-0" />
      </Link>
    </div>
  )
}

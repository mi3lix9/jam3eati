import { useState } from "react"
import { Link, createFileRoute } from "@tanstack/react-router"
import type { LinkProps } from "@tanstack/react-router"
import {
  BellRingIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  LayoutGridIcon,
  PlusIcon,
  ReceiptIcon,
  SendIcon,
  UsersIcon,
} from "lucide-react"
import { cn } from "cn"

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
  useFormatNumber,
  useLocale,
  useT,
} from "@/i18n"
import type { ManagerHome } from "@/server/manager/circles"
import { getManagerHome } from "@/server/manager/circles"
import type { ReviewPayment } from "@/server/manager/payments"

import { Pill } from "./-components/panel"
import type { Tone } from "./-components/panel"
import { ReceiptSheet } from "./-components/receipt-sheet"
import { SlotFillBar } from "./-components/shared"

export const Route = createFileRoute("/manager/")({
  loader: () => getManagerHome(),
  head: () => ({ meta: [{ title: "الرئيسية · جمعيتي" }] }),
  component: HomePage,
  pendingComponent: HomeSkeleton,
})

type HomeCircle = ManagerHome["circles"][number]
/** More receipts than this are left to their circle's page. */
const MAX_RECEIPTS = 5

/** What needs the manager, then every circle. */
function HomePage() {
  const t = useT()
  const { circles, receipts } = Route.useLoaderData()
  const [receipt, setReceipt] = useState<ReviewPayment | null>(null)

  if (circles.length === 0) {
    return (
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
          <Button className="h-12 rounded-xl px-5 text-base" asChild>
            <Link to="/manager/circles/new">
              <PlusIcon />
              {t("manager.circles.new")}
            </Link>
          </Button>
        </EmptyContent>
      </Empty>
    )
  }

  return (
    <div className="grid gap-6 md:grid-cols-2 md:items-start">
      <Tasks circles={circles} receipts={receipts} onReceipt={setReceipt} />
      <section className="flex flex-col gap-2.5">
        <h2 className="text-lg font-bold">{t("manager.home.circles")}</h2>
        {circles.map((c) => (
          <CircleCard key={c.id} circle={c} />
        ))}
        <Button variant="secondary" className="h-12 rounded-xl" asChild>
          <Link to="/manager/circles/new">
            <PlusIcon />
            {t("manager.circles.new")}
          </Link>
        </Button>
      </section>
      <ReceiptSheet payment={receipt} onClose={() => setReceipt(null)} />
    </div>
  )
}

function HomeSkeleton() {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Skeleton className="h-56 rounded-2xl" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-36 rounded-2xl" />
        <Skeleton className="h-36 rounded-2xl" />
      </div>
    </div>
  )
}

function Tasks({
  circles,
  receipts,
  onReceipt,
}: {
  circles: HomeCircle[]
  receipts: ReviewPayment[]
  onReceipt: (payment: ReviewPayment) => void
}) {
  const t = useT()
  const count = useCount()
  const formatMoney = useFormatMoney()
  const to = (c: HomeCircle) => ({
    to: "/manager/circles/$circleId" as const,
    params: { circleId: c.id },
  })
  const more = receipts.length - MAX_RECEIPTS
  const tasks = [
    ...circles.flatMap((c) =>
      c.month && c.month.toSend.people > 0
        ? [
            <Task
              key={`send-${c.id}`}
              icon={SendIcon}
              tone="gold"
              title={t("manager.home.send", {
                amount: formatMoney(c.month.toSend.amount),
              })}
              note={`${t("manager.home.receivers", { count: c.month.toSend.people })} · ${c.name}`}
              link={to(c)}
            />,
          ]
        : []
    ),
    ...receipts
      .slice(0, MAX_RECEIPTS)
      .map((p) => (
        <Task
          key={p.id}
          icon={ReceiptIcon}
          tone="info"
          title={t("manager.home.receipt", { name: p.memberName })}
          note={`${formatMoney(p.amount)} · ${p.circleName}`}
          onClick={() => onReceipt(p)}
        />
      )),
    ...(more > 0
      ? [
          <p key="more" className="px-4 py-3 text-sm text-muted-foreground">
            {t("manager.home.moreReceipts", { count: more })}
          </p>,
        ]
      : []),
    ...circles.flatMap((c) =>
      c.pendingRegistrations > 0
        ? [
            <Task
              key={`join-${c.id}`}
              icon={UsersIcon}
              tone="info"
              title={t("manager.home.requests", {
                count: c.pendingRegistrations,
              })}
              note={c.name}
              link={to(c)}
            />,
          ]
        : []
    ),
    ...circles.flatMap((c) =>
      c.month && c.month.owingMembers > 0
        ? [
            <Task
              key={`owe-${c.id}`}
              icon={BellRingIcon}
              tone="due"
              title={t("manager.home.owing", {
                members: count("member", c.month.owingMembers),
              })}
              note={`${formatMoney(c.month.owed)} · ${c.name}`}
              link={to(c)}
            />,
          ]
        : []
    ),
  ]
  return (
    <section className="flex flex-col gap-2.5">
      <h1 className="text-lg font-bold">{t("manager.home.todo")}</h1>
      {tasks.length === 0 ? (
        <p className="flex items-center gap-3 rounded-2xl border bg-card p-4 font-medium text-emerald-800 dark:text-success">
          <CheckIcon className="size-5 shrink-0" />
          {t("manager.home.nothing")}
        </p>
      ) : (
        <div className="divide-y overflow-hidden rounded-2xl border bg-card">
          {tasks}
        </div>
      )}
    </section>
  )
}

const TASK_ICON = {
  gold: "bg-amber-400/20 text-amber-800 dark:text-amber-400",
  info: "bg-primary/10 text-primary",
  due: "bg-unpaid/15 text-orange-800 dark:text-unpaid",
}

/** One thing to do: opens its circle, or does it right here. */
function Task({
  icon: Icon,
  tone,
  title,
  note,
  link,
  onClick,
}: {
  icon: typeof SendIcon
  tone: keyof typeof TASK_ICON
  title: string
  note: string
  link?: Pick<LinkProps, "to" | "params">
  onClick?: () => void
}) {
  const NextIcon = useLocale() === "ar" ? ChevronLeftIcon : ChevronRightIcon
  const className =
    "flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-start transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
  const content = (
    <>
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-xl",
          TASK_ICON[tone]
        )}
      >
        <Icon className="size-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold break-words">{title}</span>
        <span className="text-sm text-muted-foreground tabular-nums">
          {note}
        </span>
      </span>
      <NextIcon className="size-5 shrink-0 text-muted-foreground" />
    </>
  )
  return link ? (
    <Link {...link} className={className}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={className}>
      {content}
    </button>
  )
}

function CircleCard({ circle: c }: { circle: HomeCircle }) {
  const t = useT()
  const count = useCount()
  const formatNumber = useFormatNumber()
  const formatMoney = useFormatMoney()
  const formatMonth = useFormatMonth()
  const { month } = c
  const [tone, status]: [Tone, string] =
    c.status === "draft"
      ? ["info", t("manager.status.draft")]
      : c.status === "completed" || c.currentMonth > c.durationMonths
        ? ["muted", t("manager.status.completed")]
        : c.currentMonth < 1
          ? ["muted", t("manager.month.notStarted")]
          : month?.stage === "paying"
            ? ["gold", t("manager.month.timeToSend")]
            : month?.stage === "complete"
              ? ["ok", t("manager.month.complete")]
              : ["due", t("manager.home.collecting")]
  const timing =
    c.currentMonth < 1 || c.status === "draft"
      ? t("manager.circles.startsIn", { month: formatMonth(c.startMonth) })
      : c.currentMonth > c.durationMonths || c.status === "completed"
        ? t("manager.circles.ended")
        : [
            t("manager.month.of", {
              index: c.currentMonth,
              total: c.durationMonths,
            }),
            month?.stage === "collecting" &&
              c.collectionOpen &&
              (month.daysLeft === 0
                ? t("manager.month.lastDay")
                : t("manager.month.daysLeft", {
                    days: count("day", month.daysLeft),
                  })),
          ]
            .filter(Boolean)
            .join(" · ")

  return (
    <Link
      to="/manager/circles/$circleId"
      params={{ circleId: c.id }}
      className="flex flex-col gap-2.5 rounded-2xl border bg-card p-4 transition-colors outline-none hover:border-primary/40 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 text-lg leading-snug font-bold break-words">
          {c.name}
        </h3>
        <Pill tone={tone}>{status}</Pill>
      </span>
      {month && c.currentMonth >= 1 && (
        <>
          <span className="tabular-nums">
            {t("manager.month.received", {
              amount: formatNumber(month.collected),
              total: formatMoney(month.expected),
            })}
          </span>
          <span
            aria-hidden
            className="flex h-2 overflow-hidden rounded-full bg-muted"
          >
            <span
              className="bg-success"
              style={{
                width: `${month.expected > 0 ? Math.min(100, (month.collected / month.expected) * 100) : 0}%`,
              }}
            />
          </span>
        </>
      )}
      {c.status === "draft" && (
        <>
          <span className="tabular-nums">
            {t("manager.slots.filled", {
              taken: c.totalShares,
              total: c.capacity,
            })}
          </span>
          <SlotFillBar
            approved={c.approvedSlots}
            pending={c.pendingSlots}
            capacity={c.capacity}
          />
        </>
      )}
      <span className="text-sm text-muted-foreground">{timing}</span>
    </Link>
  )
}

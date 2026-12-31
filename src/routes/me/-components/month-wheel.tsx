import { useState } from "react"
import { Link } from "@tanstack/react-router"
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { cn } from "cn"

import { ColorKey } from "@/components/color-key"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  useCount,
  useFormatDayMonth,
  useFormatMoney,
  useFormatMonth,
  useFormatNumber,
  useLocale,
  useT,
} from "@/i18n"
import { memberWheel, waitUnit, wheelKey } from "@/lib/member-wheel"
import type {
  InstallmentState,
  MemberWheel,
  WheelColor,
  WheelMonth,
} from "@/lib/member-wheel"
import { ringSlice } from "@/lib/ring"
import { calendarMonth, collectionWindow } from "@/server/domain"
import type { MemberCircle } from "@/server/member/circles"

import { PayDialog, TurnPanel, TurnPayHint, currentTurn } from "./member-ui"

const INSTALLMENT_FILL: Record<InstallmentState, string> = {
  paid: "fill-success/55",
  deducted: "fill-sky-500",
  due: "fill-unpaid",
  overdue: "fill-destructive",
  review: "fill-primary",
  upcoming: "fill-muted",
}

const INSTALLMENT_BADGE: Record<InstallmentState, string> = {
  paid: "bg-success/15 text-emerald-800 dark:text-success",
  deducted: "bg-sky-500/15 text-sky-800 dark:text-sky-300",
  due: "bg-unpaid/15 text-orange-800 dark:text-unpaid",
  overdue: "bg-destructive/15 text-destructive",
  review: "bg-primary/15 text-primary",
  upcoming: "bg-muted text-muted-foreground",
}

/** Same colors as the slices, for the key's swatches. */
const SWATCH: Record<WheelColor, string> = {
  toReceive: "bg-amber-400",
  received: "bg-success",
  paid: "bg-success/55",
  deducted: "bg-sky-500",
  due: "bg-unpaid",
  overdue: "bg-destructive",
  review: "bg-primary",
  upcoming: "bg-muted",
}

const GOLD_TEXT = "text-amber-700 dark:text-amber-400"
const GREEN_TEXT = "text-emerald-800 dark:text-success"

/** A running circle for its member: next payout, installments, and the end. */
export function RunningCircle({ circle }: { circle: MemberCircle }) {
  const t = useT()
  const locale = useLocale()
  const count = useCount()
  const formatMonth = useFormatMonth()
  const formatDayMonth = useFormatDayMonth()
  const wheel = memberWheel(circle)
  const NextIcon = locale === "ar" ? ChevronLeftIcon : ChevronRightIcon
  const end = waitUnit(wheel.daysToEnd)

  return (
    <section className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="min-w-0 text-xl font-bold break-words">
          {circle.circleName}
        </h2>
        <Button
          variant="ghost"
          className="-me-2 h-11 text-muted-foreground"
          asChild
        >
          <Link
            to="/me/circles/$membershipId"
            params={{ membershipId: circle.membershipId }}
          >
            {t("member.circle.details")}
            <NextIcon />
          </Link>
        </Button>
      </div>

      <div className="grid gap-5 md:grid-cols-2 md:items-center md:gap-8">
        <div className="flex min-w-0 flex-col gap-3">
          <MonthWheel circle={circle} wheel={wheel} />
          <p className="text-center text-sm text-balance text-muted-foreground">
            {wheel.next && wheel.next.days >= 0 && (
              <>
                {t("member.wheel.expected", {
                  date: formatDayMonth(wheel.next.expected),
                })}
                <br />
              </>
            )}
            {t("member.wheel.hint")}
          </p>
          <ColorKey
            label={t("common.colorKey")}
            items={wheelKey(wheel.months).map(({ color, count: n }) => ({
              id: color,
              swatch: SWATCH[color],
              label: t(`member.wheel.key.${color}`),
              value: count("month", n),
            }))}
          />
          {wheel.months.some((m) => m.turn) && (
            <p className="text-center text-xs text-balance text-muted-foreground">
              {t("member.wheel.key.inner")}
            </p>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-col gap-3">
            <Meter
              label={t("member.wheel.paid")}
              value={wheel.paid}
              total={wheel.toPay}
              className="bg-success/55"
            />
            <Meter
              label={t("member.wheel.received")}
              value={wheel.received}
              total={wheel.toReceive}
              className="bg-success"
            />
            <div className="flex justify-between gap-3 text-sm">
              <span className="text-muted-foreground">
                {t("member.wheel.endsIn", {
                  month: formatMonth(
                    calendarMonth(circle.startMonth, circle.durationMonths)
                  ),
                })}
              </span>
              <span className="font-medium">
                {wheel.daysToEnd < 0
                  ? t("member.circle.ended")
                  : t("member.wheel.after", { time: count(end.unit, end.n) })}
              </span>
            </div>
          </div>
          <InstallmentCard circle={circle} wheel={wheel} />
        </div>
      </div>
    </section>
  )
}

/** More labels than this would overlap. */
const MAX_LABELS = 24

/** One slice per month; gold ones are the member's payout months. */
function MonthWheel({
  circle,
  wheel,
}: {
  circle: MemberCircle
  wheel: MemberWheel
}) {
  const t = useT()
  const formatMonth = useFormatMonth()
  const formatMoney = useFormatMoney()
  const [selected, setSelected] = useState<number | null>(null)
  const { months } = wheel
  const step = (2 * Math.PI) / months.length
  const gap = Math.min(0.036, step * 0.3)

  function describe(m: WheelMonth): string {
    const parts = [
      formatMonth(m.calendarMonth),
      `${t("member.circle.monthlyDue")}: ${t(`member.wheel.state.${m.installment}`)}`,
    ]
    if (m.turn) {
      parts.push(
        `${t(m.turn.received ? "member.wheel.gotIt" : "member.wheel.willGet")} ${formatMoney(m.turn.amount)}`
      )
    }
    return parts.join(" · ")
  }

  return (
    <div className="relative mx-auto w-full max-w-75">
      <svg
        viewBox="0 0 200 200"
        role="group"
        aria-label={t("member.circle.months")}
        className="block w-full"
      >
        {months.map((m) => {
          const from = (m.month - 1) * step + gap / 2
          const to = m.month * step - gap / 2
          const middle = (from + to) / 2
          const active = selected === m.month
          const outer = (m.turn ? 93 : 86) + (active ? 5 : 0)
          const radius = m.turn ? 79 : 74
          const toggle = () => setSelected(active ? null : m.month)
          return (
            <g
              key={m.month}
              role="button"
              tabIndex={0}
              aria-pressed={active}
              aria-label={describe(m)}
              onClick={toggle}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return
                event.preventDefault()
                toggle()
              }}
              className={cn(
                "cursor-pointer transition-opacity outline-none focus-visible:stroke-ring focus-visible:stroke-2",
                selected !== null && !active && "opacity-50"
              )}
            >
              <path
                d={ringSlice(from, to, 61, outer)}
                className={
                  m.turn
                    ? m.turn.received
                      ? "fill-success"
                      : "fill-amber-400"
                    : INSTALLMENT_FILL[m.installment]
                }
              />
              {/* Gold hides whether the month itself is paid: show it inside. */}
              {m.turn && (
                <path
                  d={ringSlice(from, to, 55, 59)}
                  className={INSTALLMENT_FILL[m.installment]}
                />
              )}
              {months.length <= MAX_LABELS && (
                <text
                  x={(100 + radius * Math.sin(middle)).toFixed(2)}
                  y={(100 - radius * Math.cos(middle)).toFixed(2)}
                  textAnchor="middle"
                  dominantBaseline="central"
                  stroke="none"
                  className={cn(
                    "text-[10px] font-bold tabular-nums",
                    m.turn
                      ? m.turn.received
                        ? "fill-emerald-950"
                        : "fill-amber-950"
                      : m.installment === "paid"
                        ? "fill-foreground"
                        : m.installment === "due"
                          ? "fill-orange-950"
                          : m.installment === "upcoming"
                            ? "fill-muted-foreground"
                            : "fill-background"
                  )}
                >
                  {m.month}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      <div
        aria-live="polite"
        className="pointer-events-none absolute inset-[24%] flex flex-col items-center justify-center text-center"
      >
        {selected === null ? (
          <WheelCenter circle={circle} wheel={wheel} />
        ) : (
          <MonthCenter circle={circle} month={months[selected - 1]} />
        )}
      </div>
    </div>
  )
}

/** Time until the next payout or, once all are received, until the end. */
function WheelCenter({
  circle,
  wheel: { next, allReceived, daysToEnd },
}: {
  circle: MemberCircle
  wheel: MemberWheel
}) {
  const t = useT()
  const count = useCount()
  const formatMoney = useFormatMoney()
  const small = "text-xs text-muted-foreground"
  const big = "text-2xl leading-tight font-bold tabular-nums"
  if (next) {
    const wait = waitUnit(next.days)
    return (
      <>
        <span className={small}>
          {t(next.days > 0 ? "member.wheel.nextIn" : "member.wheel.next")}
        </span>
        <span className={next.days < 0 ? "text-lg font-bold" : big}>
          {next.days > 0
            ? count(wait.unit, wait.n)
            : t(
                next.days === 0 ? "member.wheel.today" : "member.wheel.waiting"
              )}
        </span>
        <span className={cn("text-sm font-semibold tabular-nums", GOLD_TEXT)}>
          {formatMoney(next.amount)}
        </span>
      </>
    )
  }
  if (!allReceived) {
    return (
      <>
        <span className={small}>{t("member.payout.title")}</span>
        <span className="font-bold">{t("member.payout.unassigned")}</span>
      </>
    )
  }
  const end = waitUnit(daysToEnd)
  return (
    <>
      <span className={cn("text-xs font-medium", GREEN_TEXT)}>
        {t("member.wheel.allReceived")}
      </span>
      {daysToEnd < 0 || circle.circleStatus === "completed" ? (
        <span className="font-bold">{t("member.circle.ended")}</span>
      ) : (
        <>
          <span className={big}>{count(end.unit, end.n)}</span>
          <span className={small}>{t("member.wheel.toEnd")}</span>
        </>
      )}
    </>
  )
}

/** The tapped month: what the member receives and pays in it. */
function MonthCenter({
  circle,
  month,
}: {
  circle: MemberCircle
  month: WheelMonth
}) {
  const t = useT()
  const formatMonth = useFormatMonth()
  const formatMoney = useFormatMoney()
  const { turn, installment } = month
  return (
    <>
      <span className="text-sm font-semibold">
        {formatMonth(month.calendarMonth)}
      </span>
      {turn && (
        <span
          className={cn(
            "text-sm font-semibold tabular-nums",
            turn.received ? GREEN_TEXT : GOLD_TEXT
          )}
        >
          {t(turn.received ? "member.wheel.gotIt" : "member.wheel.willGet")}{" "}
          {formatMoney(turn.amount)}
        </span>
      )}
      <span className="mt-1 text-xs text-muted-foreground tabular-nums">
        {t("member.wheel.installment", {
          amount: formatMoney(circle.monthlyDue),
        })}
      </span>
      <span
        className={cn(
          "mt-1 rounded-full px-2 text-xs leading-5 font-medium",
          INSTALLMENT_BADGE[installment]
        )}
      >
        {t(`member.wheel.state.${installment}`)}
      </span>
    </>
  )
}

function Meter({
  label,
  value,
  total,
  className,
}: {
  label: string
  value: number
  total: number
  className: string
}) {
  const t = useT()
  const formatNumber = useFormatNumber()
  const percent = total > 0 ? Math.min(100, (value / total) * 100) : 0
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between gap-3 text-sm">
        <span>{label}</span>
        <span className="text-muted-foreground tabular-nums">
          <b className="text-foreground">{formatNumber(value)}</b>{" "}
          {t("member.wheel.of", { total: formatNumber(total) })}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={value}
        className="h-2.5 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn("h-full rounded-full", className)}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  )
}

/** What to pay now. The receipt button only stands out while money is owed. */
function InstallmentCard({
  circle,
  wheel: { months, owed },
}: {
  circle: MemberCircle
  wheel: MemberWheel
}) {
  const t = useT()
  const formatMoney = useFormatMoney()
  const formatMonth = useFormatMonth()
  const status = useInstallmentStatus(circle, owed)

  const turn = currentTurn(circle)
  if (turn && owed.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <TurnPanel turn={turn} />
        {circle.payableMonths > 0 && (
          <PayDialog
            circle={circle}
            variant="secondary"
            className="h-12 w-full rounded-xl text-base"
          />
        )}
        <TurnPayHint circle={circle} turn={turn} />
      </div>
    )
  }

  if (
    months.every(
      (m) => m.installment === "paid" || m.installment === "deducted"
    )
  ) {
    return (
      <p
        className={cn(
          "flex items-center gap-2 rounded-2xl border bg-card p-4 font-semibold",
          GREEN_TEXT
        )}
      >
        <CheckIcon className="size-5" />
        {t("member.circle.allPaid")}
      </p>
    )
  }

  const owes = owed.length > 0
  const current = months.at(
    Math.min(Math.max(circle.currentMonth, 1), months.length) - 1
  )
  const state = owes ? owed[0].installment : current?.installment
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm text-muted-foreground">
            {owed.length > 1
              ? t("member.wheel.owedMonths", { count: owed.length })
              : formatMonth(
                  (owes ? owed[0] : (current ?? months[0])).calendarMonth
                )}
          </span>
          <span className="text-lg font-bold tabular-nums">
            {formatMoney(circle.monthlyDue * Math.max(1, owed.length))}
          </span>
        </div>
        {state && (
          <Badge className={cn("h-7 px-3 text-sm", INSTALLMENT_BADGE[state])}>
            {t(`member.wheel.state.${state}`)}
          </Badge>
        )}
      </div>
      {status && (
        <p
          className={cn(
            "text-sm text-muted-foreground",
            state === "overdue" && "text-destructive"
          )}
        >
          {status}
        </p>
      )}
      {circle.payableMonths > 0 && (
        <PayDialog
          circle={circle}
          label={owes ? undefined : t("member.wheel.payAhead")}
          variant={owes ? "default" : "secondary"}
          className="h-12 w-full rounded-xl text-base"
        />
      )}
    </div>
  )
}

/** One line about the payment window that matters now, if any. */
function useInstallmentStatus(
  circle: MemberCircle,
  owed: WheelMonth[]
): string | null {
  const t = useT()
  const formatDayMonth = useFormatDayMonth()
  const window = (month: number) =>
    collectionWindow(calendarMonth(circle.startMonth, month))
  if (owed.length > 0) {
    const { month, installment } = owed[0]
    return t(
      installment === "overdue" ? "collection.closed" : "member.wheel.payBy",
      { date: formatDayMonth(window(month).closes) }
    )
  }
  const next = Math.max(circle.currentMonth, 0) + 1
  return next <= circle.durationMonths
    ? t("collection.next", { date: formatDayMonth(window(next).opens) })
    : null
}

/** A finished circle, everything paid and received: one line. */
export function FinishedCircles({ circles }: { circles: MemberCircle[] }) {
  const t = useT()
  const locale = useLocale()
  const formatMoney = useFormatMoney()
  const NextIcon = locale === "ar" ? ChevronLeftIcon : ChevronRightIcon
  if (circles.length === 0) return null
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="font-semibold">{t("member.finished.title")}</h2>
      <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
        {circles.map((c) => (
          <li key={c.membershipId}>
            <Link
              to="/me/circles/$membershipId"
              params={{ membershipId: c.membershipId }}
              className="flex min-h-15 items-center gap-3 px-3.5 py-2.5 transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
            >
              <CheckIcon className={cn("size-5 shrink-0", GREEN_TEXT)} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold break-words">
                  <bdi>{c.circleName}</bdi>
                </span>
                <span className="text-sm text-muted-foreground tabular-nums">
                  {t("member.finished.received", {
                    amount: formatMoney(memberWheel(c).received),
                  })}
                </span>
              </span>
              <NextIcon className="size-5 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

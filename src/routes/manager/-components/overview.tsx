import { useState } from "react"
import { Link, useRouter } from "@tanstack/react-router"
import {
  BellRingIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ReceiptIcon,
} from "lucide-react"
import { cn } from "cn"
import { toast } from "sonner"

import { ColorKey } from "@/components/color-key"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import {
  useCount,
  useFormatDayMonth,
  useFormatMoney,
  useFormatMonth,
  useFormatMonthName,
  useFormatNumber,
  useLocale,
  useT,
} from "@/i18n"
import { circleOverview, standingTotals } from "@/lib/circle-overview"
import type {
  CircleOverview,
  MemberStanding,
  OverviewMember,
} from "@/lib/circle-overview"
import { errorMessage } from "@/lib/error-message"
import { ringSlice } from "@/lib/ring"
import { calendarMonth, collectionWindow } from "@/server/domain"
import type { MonthState } from "@/server/domain"
import type { CircleDetail } from "@/server/manager/circles"
import { remindMembers } from "@/server/manager/reminders"

import { ConfirmAction } from "./shared"

const RING_CLASS: Record<MemberStanding, string> = {
  late: "fill-destructive",
  due: "fill-unpaid",
  review: "fill-primary",
  turn: "fill-amber-400",
  paid: "fill-success",
  upcoming: "fill-muted-foreground/40",
}

/** Same colors as RING_CLASS, for the key's swatches. */
const SWATCH_CLASS: Record<MemberStanding, string> = {
  late: "bg-destructive",
  due: "bg-unpaid",
  review: "bg-primary",
  turn: "bg-amber-400",
  paid: "bg-success",
  upcoming: "bg-muted-foreground/40",
}

const TEXT_CLASS: Record<MemberStanding, string> = {
  late: "text-destructive",
  due: "text-orange-800 dark:text-unpaid",
  review: "text-primary",
  turn: "text-amber-700 dark:text-amber-400",
  paid: "text-emerald-800 dark:text-success",
  upcoming: "text-muted-foreground",
}

/** Running circle at a glance: money in hand, who still owes, who gets paid. */
export function CircleOverviewPanel({ detail }: { detail: CircleDetail }) {
  const t = useT()
  const count = useCount()
  const formatNumber = useFormatNumber()
  const formatMoney = useFormatMoney()
  const formatMonth = useFormatMonth()
  const [openId, setOpenId] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<MemberStanding | null>(null)
  const overview = circleOverview(detail)
  const { circle } = detail

  const inGroup = (...standings: MemberStanding[]) =>
    overview.members.filter((m) => standings.includes(m.standing))
  const owing = inGroup("late", "due")
  const folded = (["turn", "review", "paid", "upcoming"] as const)
    .map((standing) => ({ standing, members: inGroup(standing) }))
    .filter((group) => group.members.length > 0)
  const selected =
    overview.members.find((m) => m.member.membershipId === openId) ?? null
  const toggle = (id: string) => setOpenId(openId === id ? null : id)

  return (
    <div className="grid gap-5 md:grid-cols-2 md:items-start md:gap-8">
      <div className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="font-semibold">
            {formatMonth(calendarMonth(circle.startMonth, overview.month))}
          </h2>
          <WindowStatus detail={detail} />
        </div>

        <MemberRing
          overview={overview}
          selected={selected}
          onSelect={(m) => {
            const id = m.member.membershipId
            if (openId !== id && m.standing !== "late" && m.standing !== "due")
              setExpanded(m.standing)
            toggle(id)
          }}
        />

        <div className="flex flex-col gap-2">
          <ColorKey
            label={t("common.colorKey")}
            items={standingTotals(overview).map((group) => ({
              id: group.standing,
              swatch: SWATCH_CLASS[group.standing],
              label: t(`manager.overview.key.${group.standing}`),
              value:
                group.amount > 0
                  ? `${count("member", group.members)} · ${formatNumber(group.amount)}`
                  : count("member", group.members),
            }))}
          />
          <p className="text-center text-xs text-muted-foreground">
            {t("manager.overview.key.hint")}
          </p>
        </div>

        <dl className="grid grid-cols-2">
          <div className="flex flex-col pe-3">
            <dt className="text-xs text-muted-foreground">
              {t("manager.overview.collected")}
            </dt>
            <dd
              className={cn("text-lg font-bold tabular-nums", TEXT_CLASS.paid)}
            >
              {formatMoney(overview.collected)}
            </dd>
          </div>
          <div className="flex flex-col border-s ps-3">
            <dt className="text-xs text-muted-foreground">
              {t("manager.overview.toPayOut")}
            </dt>
            <dd className="text-lg font-bold tabular-nums">
              {formatMoney(overview.toPayOut)}
            </dd>
          </div>
        </dl>

        {detail.pendingPayments > 0 && (
          <ReviewLink circleId={circle.id} count={detail.pendingPayments} />
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        <section className="flex flex-col gap-2.5">
          {owing.length > 0 ? (
            <>
              <h2 className="font-semibold">
                {t("manager.overview.owing", { count: owing.length })}
              </h2>
              <MemberList
                members={owing}
                detail={detail}
                openId={openId}
                onToggle={toggle}
              />
              {circle.status === "active" && (
                <RemindAll circleId={circle.id} owing={owing} />
              )}
            </>
          ) : (
            detail.currentMonth >= 1 && (
              <p
                className={cn(
                  "flex items-center gap-2 font-semibold",
                  TEXT_CLASS.paid
                )}
              >
                <CheckIcon className="size-5" />
                {t("manager.overview.nobodyOwes")}
              </p>
            )
          )}
        </section>

        <PayoutPots circle={circle} overview={overview} />

        <div className="flex flex-col gap-1">
          {folded.map(({ standing, members }) => (
            <section key={standing} className="flex flex-col gap-2">
              <button
                type="button"
                aria-expanded={expanded === standing}
                onClick={() =>
                  setExpanded(expanded === standing ? null : standing)
                }
                className="flex min-h-11 items-center justify-between gap-2 rounded-lg text-start font-semibold"
              >
                {t(`manager.overview.group.${standing}`, {
                  count: members.length,
                })}
                <ChevronDownIcon
                  className={cn(
                    "size-5 text-muted-foreground transition-transform",
                    expanded === standing && "rotate-180"
                  )}
                />
              </button>
              {expanded === standing && (
                <MemberList
                  members={members}
                  detail={detail}
                  openId={openId}
                  onToggle={toggle}
                />
              )}
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}

/** How long the month's payment window stays open, or when it opens/closed. */
function WindowStatus({ detail }: { detail: CircleDetail }) {
  const t = useT()
  const count = useCount()
  const formatDayMonth = useFormatDayMonth()
  const { circle, currentMonth, collectionOpen, daysLeft } = detail
  const muted = "text-sm text-muted-foreground"
  if (currentMonth > circle.durationMonths) {
    return <span className={muted}>{t("manager.circles.ended")}</span>
  }
  if (currentMonth < 1) {
    const { opens } = collectionWindow(circle.startMonth)
    return (
      <span className={muted}>
        {t("collection.next", { date: formatDayMonth(opens) })}
      </span>
    )
  }
  if (!collectionOpen) {
    const { closes } = collectionWindow(
      calendarMonth(circle.startMonth, currentMonth)
    )
    return (
      <span className={muted}>
        {t("collection.closed", { date: formatDayMonth(closes) })}
      </span>
    )
  }
  return (
    <span className={muted}>
      {daysLeft === 0
        ? t("manager.overview.lastDay")
        : t("manager.overview.daysLeft", { days: count("day", daysLeft) })}
    </span>
  )
}

/**
 * One slice per member, sized by shares. Tapping a slice shows that member in
 * the middle. Pointer-only: the lists below offer the same by keyboard.
 */
function MemberRing({
  overview,
  selected,
  onSelect,
}: {
  overview: CircleOverview
  selected: OverviewMember | null
  onSelect: (member: OverviewMember) => void
}) {
  const t = useT()
  const formatNumber = useFormatNumber()
  // Paid first, so green fills clockwise from the top as money arrives.
  const slices = [...overview.members].reverse()
  const total = slices.reduce((sum, m) => sum + m.member.shareCount, 0)
  let angle = 0
  return (
    <div className="relative mx-auto w-full max-w-68">
      <svg viewBox="0 0 200 200" aria-hidden className="block w-full">
        {total === 0 && (
          <circle
            cx="100"
            cy="100"
            r="85"
            fill="none"
            strokeWidth="18"
            className="stroke-muted"
          />
        )}
        {slices.map((m) => {
          const width = (m.member.shareCount / Math.max(total, 1)) * 2 * Math.PI
          if (width === 0) return null
          const gap = Math.min(0.035, width * 0.3)
          const from = angle + gap / 2
          angle += width
          const active = selected === m
          return (
            <path
              key={m.member.membershipId}
              d={ringSlice(from, angle - gap / 2, 76, active ? 99 : 94)}
              className={cn(
                "cursor-pointer transition-opacity",
                RING_CLASS[m.standing],
                selected && !active && "opacity-45"
              )}
              onClick={() => onSelect(m)}
            />
          )
        })}
      </svg>
      <div
        aria-live="polite"
        className="pointer-events-none absolute inset-[16%] flex flex-col items-center justify-center text-center"
      >
        {selected ? (
          <>
            <bdi className="line-clamp-2 font-semibold">
              {selected.member.name}
            </bdi>
            <span className="text-3xl font-bold tabular-nums">
              {formatNumber(
                selected.standing === "turn"
                  ? selected.receives
                  : selected.owed || selected.member.monthlyDue
              )}
            </span>
            <span className={TEXT_CLASS[selected.standing]}>
              {t(`manager.overview.standing.${selected.standing}`)}
            </span>
          </>
        ) : (
          <>
            <span className="text-sm text-muted-foreground">
              {t("manager.overview.balance")}
            </span>
            <span className="text-3xl font-bold tabular-nums">
              {formatNumber(overview.balance)}
            </span>
            {overview.owed > 0 && (
              <span className={TEXT_CLASS.due}>
                {t("manager.overview.remaining", {
                  amount: formatNumber(overview.owed),
                })}
              </span>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function ReviewLink({ circleId, count }: { circleId: string; count: number }) {
  const t = useT()
  const NextIcon = useLocale() === "ar" ? ChevronLeftIcon : ChevronRightIcon
  return (
    <Link
      to="/manager/payments"
      search={{ circleId }}
      className="flex min-h-12 items-center gap-2.5 rounded-xl bg-primary/12 px-3.5 py-2 font-medium transition-colors hover:bg-primary/20"
    >
      <ReceiptIcon className="size-5 shrink-0 text-primary" />
      <span className="flex-1">{t("manager.overview.review", { count })}</span>
      <NextIcon className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  )
}

function MemberList({
  members,
  detail,
  openId,
  onToggle,
}: {
  members: OverviewMember[]
  detail: CircleDetail
  openId: string | null
  onToggle: (membershipId: string) => void
}) {
  const t = useT()
  const formatMoney = useFormatMoney()
  const formatMonthName = useFormatMonthName()
  const { circle } = detail
  return (
    <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
      {members.map((m) => {
        const { member, standing } = m
        const open = openId === member.membershipId
        const owes = standing === "late" || standing === "due"
        return (
          <li key={member.membershipId}>
            <div className="flex min-h-15 items-center gap-2 pe-3">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => onToggle(member.membershipId)}
                className="flex min-w-0 flex-1 flex-col justify-center self-stretch rounded-lg py-2 ps-3 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
              >
                <span className="max-w-full font-semibold break-words">
                  <bdi>{member.name}</bdi>
                </span>
                <span
                  className={cn(
                    "text-sm tabular-nums",
                    owes ? TEXT_CLASS[standing] : "text-muted-foreground"
                  )}
                >
                  {standing === "turn"
                    ? t("manager.turn.receives", {
                        amount: formatMoney(m.receives),
                      })
                    : formatMoney(owes ? m.owed : member.monthlyDue)}
                  {m.lateSince !== null &&
                    ` · ${t("manager.overview.lateSince", {
                      month: formatMonthName(
                        calendarMonth(circle.startMonth, m.lateSince)
                      ),
                    })}`}
                </span>
              </button>
              {owes && circle.status === "active" && (
                <RemindButton
                  circleId={circle.id}
                  membershipId={member.membershipId}
                  reminded={member.remindedToday}
                />
              )}
            </div>
            {open && <MemberYear member={m} detail={detail} />}
          </li>
        )
      })}
    </ul>
  )
}

const CELL_CLASS: Record<MonthState, string> = {
  paid: "bg-success/15 text-emerald-800 dark:text-success",
  deducted: "bg-amber-400/20 text-amber-800 dark:text-amber-400",
  due: "bg-unpaid/15 text-orange-800 dark:text-unpaid",
  overdue: "bg-destructive/15 text-destructive",
  upcoming: "bg-muted text-muted-foreground",
}
const CELL_MARK: Record<MonthState, string> = {
  paid: "✓",
  deducted: "−",
  due: "!",
  overdue: "✕",
  upcoming: "·",
}

/** Every month of one member, without sideways scrolling. */
function MemberYear({
  member: { member, payoutMonths },
  detail: { circle },
}: {
  member: OverviewMember
  detail: CircleDetail
}) {
  const t = useT()
  const count = useCount()
  const formatMoney = useFormatMoney()
  const formatMonthName = useFormatMonthName()
  const separator = useLocale() === "ar" ? "، " : ", "
  const monthName = (month: number) =>
    formatMonthName(calendarMonth(circle.startMonth, month))
  return (
    <div className="flex flex-col gap-3 px-3 pt-1 pb-3.5">
      <ol className="grid grid-cols-6 gap-1.5">
        {member.states.map((state, i) => (
          <li
            key={i}
            className={cn(
              "flex min-w-0 flex-col items-center rounded-lg py-1 text-[0.7rem]",
              CELL_CLASS[state]
            )}
          >
            <span aria-hidden className="text-sm leading-5 font-bold">
              {CELL_MARK[state]}
            </span>
            <span className="max-w-full truncate">{monthName(i + 1)}</span>
            <span className="sr-only">{t(`month.${state}`)}</span>
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted-foreground">
        {t("manager.overview.memberSummary", {
          slots: count("slot", member.shareCount),
          amount: formatMoney(member.monthlyDue),
        })}
        {payoutMonths.length > 0 && (
          <>
            <br />
            {t("manager.overview.receivesIn", {
              months: payoutMonths.map(monthName).join(separator),
            })}
          </>
        )}
      </p>
    </div>
  )
}

function RemindButton({
  circleId,
  membershipId,
  reminded,
}: {
  circleId: string
  membershipId: string
  reminded: boolean
}) {
  const t = useT()
  const router = useRouter()
  const [pending, setPending] = useState(false)

  async function remind() {
    setPending(true)
    try {
      const [outcome] = await remindMembers({
        data: { circleId, membershipId },
      })
      const message = t(`manager.remind.${outcome}`)
      if (outcome === "sent") toast.success(message)
      else if (outcome === "failed" || outcome === "unreachable")
        toast.error(message)
      else toast.info(message)
      await router.invalidate()
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setPending(false)
    }
  }

  return (
    <Button
      variant="secondary"
      className="h-10 shrink-0 rounded-xl px-3"
      disabled={reminded || pending}
      onClick={remind}
    >
      {pending ? <Spinner /> : reminded ? <CheckIcon /> : <BellRingIcon />}
      {t(reminded ? "manager.remind.done" : "manager.remind.one")}
    </Button>
  )
}

function RemindAll({
  circleId,
  owing,
}: {
  circleId: string
  owing: OverviewMember[]
}) {
  const t = useT()
  const router = useRouter()
  const waiting = owing.filter((m) => !m.member.remindedToday).length
  if (waiting === 0) {
    return (
      <p className="text-center text-sm text-muted-foreground">
        {t("manager.remind.allDone")}
      </p>
    )
  }
  return (
    <ConfirmAction
      trigger={
        <Button className="h-11 w-full rounded-xl">
          <BellRingIcon />
          {t("manager.remind.all", { count: waiting })}
        </Button>
      }
      title={t("manager.remind.confirmTitle")}
      description={t("manager.remind.confirmDescription", { count: waiting })}
      confirmLabel={t("manager.remind.confirm")}
      onConfirm={async () => {
        const outcomes = await remindMembers({ data: { circleId } })
        const sent = outcomes.filter((o) => o === "sent").length
        const missed = outcomes.filter(
          (o) => o === "failed" || o === "unreachable"
        ).length
        if (missed > 0)
          toast.error(t("manager.remind.partial", { sent, missed }))
        else toast.success(t("manager.remind.sentCount", { count: sent }))
        await router.invalidate()
      }}
    />
  )
}

/** This month's receivers, filled in turn by the money in hand. */
function PayoutPots({
  circle,
  overview,
}: {
  circle: CircleDetail["circle"]
  overview: CircleOverview
}) {
  const t = useT()
  const formatNumber = useFormatNumber()
  const { payouts, payoutsCovered, toPayOut } = overview
  if (payouts.length === 0) return null
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-end justify-between gap-3">
        <div className="flex flex-col">
          <h2 className="font-semibold">{t("manager.overview.receivers")}</h2>
          <p className="text-sm text-muted-foreground">
            {toPayOut === 0
              ? t("manager.overview.allSent")
              : t("manager.overview.covers", {
                  covered: payoutsCovered,
                  total: payouts.length,
                })}
          </p>
        </div>
        <Button variant="outline" className="h-10 rounded-xl" asChild>
          <Link
            to="/manager/circles/$circleId"
            params={{ circleId: circle.id }}
            search={{ tab: "payouts" }}
          >
            {t("manager.tabs.payouts")}
          </Link>
        </Button>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {payouts.some((p) => !p.share.payout && p.funded > 0) && (
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-full bg-amber-400" />
            {t("manager.overview.key.ready")}
          </span>
        )}
        {payouts.some((p) => p.share.payout) && (
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-full bg-success" />
            {t("manager.overview.key.sent")}
          </span>
        )}
      </p>
      <ul className="grid grid-cols-4 gap-2">
        {payouts.map(({ share, amount, funded }) => (
          <li
            key={share.id}
            className="flex min-w-0 flex-col items-center gap-1 text-center text-xs"
          >
            <div
              className={cn(
                "relative flex h-15 w-full justify-center overflow-hidden rounded-t-lg rounded-b-2xl bg-muted pb-1 text-sm font-bold tabular-nums",
                funded > 0 && funded < 1 ? "items-end" : "items-center"
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "absolute inset-x-0 bottom-0",
                  share.payout ? "bg-success" : "bg-amber-400"
                )}
                style={{ height: `${funded * 100}%` }}
              />
              {/* A thin fill cannot carry dark text: keep it on the track. */}
              <span
                className={cn("relative", funded >= 0.4 && "text-amber-950")}
              >
                {funded === 1 ? (
                  <span className="flex items-center gap-1 text-xs">
                    <CheckIcon className="size-4" />
                    {t(
                      share.payout
                        ? "manager.payouts.sent"
                        : "manager.overview.ready"
                    )}
                  </span>
                ) : (
                  formatNumber(Math.round(funded * amount))
                )}
              </span>
            </div>
            <bdi className="max-w-full break-words">{share.memberName}</bdi>
          </li>
        ))}
      </ul>
    </section>
  )
}

import { useState } from "react"
import {
  CalendarIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ReceiptIcon,
  SendIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  useCount,
  useFormatDate,
  useFormatDayMonth,
  useFormatMoney,
  useFormatMonth,
  useFormatMonthName,
  useFormatNumber,
  useLocale,
  useT,
} from "@/i18n"
import { circleMonth, focusMonth } from "@/lib/circle-month"
import type { MonthMember, MonthReceiver } from "@/lib/circle-month"
import type { MemberStanding } from "@/lib/circle-overview"
import type { Recipient } from "@/lib/recipients"
import { calendarMonth, collectionWindow } from "@/server/domain"
import type { CircleDetail, CircleShare } from "@/server/manager/circles"
import type { ReviewPayment } from "@/server/manager/payments"

import { CircleHeader } from "./circle-header"
import { CompleteButton, InfoSheet, allPaidOut } from "./info-sheet"
import { MemberSheet } from "./member-sheet"
import { Fold, Panel, PanelHeader, PersonRow, Pill } from "./panel"
import { ReceiptSheet } from "./receipt-sheet"
import { RemindButton, RemindGroup } from "./remind"
import {
  RingCenter,
  STANDING_DOT,
  STANDING_STROKE,
  STANDING_TEXT,
  StatusRing,
} from "./status-ring"
import { TransferSheet } from "./transfer-sheet"
import { TurnList, TurnSheet } from "./turns"

type Open =
  | { sheet: "info" }
  | { sheet: "member"; id: string }
  | { sheet: "receipt"; id: string }
  | { sheet: "transfer"; recipient: Recipient }
  | { sheet: "turn"; share: CircleShare }

/** Clockwise from the top: green fills the ring as money arrives. */
const RING_ORDER: MemberStanding[] = [
  "paid",
  "turn",
  "review",
  "due",
  "late",
  "upcoming",
]
/** Rows of the paying card; receivers have their own card. */
const PAYING: MemberStanding[] = ["late", "due", "review", "paid", "upcoming"]
const OPEN_FIRST: Array<MemberStanding | "turns"> = ["late", "due", "review"]
/** Longer lists show the first three until asked for the rest. */
const SHORT_LIST = 4

/** The page of a running or completed circle: one month at a time. */
export function ActiveCircle({
  detail,
  payments,
  initial,
}: {
  detail: CircleDetail
  payments: ReviewPayment[]
  /** Opened from a link to a receipt or a member. */
  initial: { receipt?: string; member?: string }
}) {
  const t = useT()
  const count = useCount()
  const formatNumber = useFormatNumber()
  const formatMoney = useFormatMoney()
  const formatMonth = useFormatMonth()
  const formatMonthName = useFormatMonthName()
  const formatDayMonth = useFormatDayMonth()
  const { circle, currentMonth } = detail
  const focus = focusMonth(detail)
  const [month, setMonth] = useState(focus)
  const [picked, setPicked] = useState<MemberStanding | null>(null)
  const [folds, setFolds] = useState(() => new Set(OPEN_FIRST))
  const [open, setOpen] = useState<Open | null>(() =>
    initial.receipt
      ? { sheet: "receipt", id: initial.receipt }
      : initial.member
        ? { sheet: "member", id: initial.member }
        : null
  )
  const close = () => setOpen(null)

  const view = circleMonth(detail, month)
  const focused = month === focus ? view : circleMonth(detail, focus)
  const active = circle.status === "active"
  const monthOf = (m: number) => calendarMonth(circle.startMonth, m)
  const inGroup = (...standings: MemberStanding[]) =>
    view.members.filter((m) => standings.includes(m.standing))
  const sum = (members: MonthMember[]) =>
    members.reduce((total, m) => total + m.amount, 0)
  // Newest first, so the last one has waited longest.
  const pendingReceipt = (membershipId?: string) =>
    payments
      .filter(
        (p) =>
          p.status === "pending" &&
          (membershipId === undefined || p.membershipId === membershipId)
      )
      .at(-1)

  function select(id: MemberStanding | null) {
    setPicked(id)
    setFolds(new Set(id ? [id] : OPEN_FIRST))
  }
  function goTo(m: number) {
    setMonth(m)
    select(null)
  }
  function toggle(id: MemberStanding | "turns") {
    const next = new Set(folds)
    if (!next.delete(id)) next.add(id)
    setFolds(next)
  }

  const unsent = view.receivers.filter((r) => r.sentAt === null)
  // Gold means money to hand over, so it leaves the ring once all is sent.
  const ringGroups = RING_ORDER.filter(
    (id) => id !== "turn" || unsent.length > 0
  )
  const selected = picked && ringGroups.includes(picked) ? picked : null
  const selectedMembers = selected ? inGroup(selected) : []
  // Sending comes first once nobody is left to pay.
  const sending =
    view.phase !== "future" &&
    unsent.length > 0 &&
    inGroup("late", "due", "review").length === 0
  const paying = (
    <Panel key="paying">
      <PanelHeader
        title={t("manager.month.paying")}
        note={t("manager.month.received", {
          amount: formatNumber(view.collected),
          total: formatMoney(view.expected),
        })}
      />
      {PAYING.map((standing) => {
        const members = inGroup(standing)
        return (
          members.length > 0 && (
            <Fold
              key={standing}
              label={t(`manager.month.group.${standing}`)}
              value={`${count("member", members.length)} · ${formatNumber(sum(members))}`}
              dot={STANDING_DOT[standing]}
              open={folds.has(standing)}
              onToggle={() => toggle(standing)}
            >
              <ShortList
                key={`${month}-${standing}`}
                items={members.map((m) => (
                  <PayerRow
                    key={m.member.membershipId}
                    payer={m}
                    detail={detail}
                    receipt={pendingReceipt(m.member.membershipId)}
                    onOpen={() =>
                      setOpen({ sheet: "member", id: m.member.membershipId })
                    }
                    onReceipt={(id) => setOpen({ sheet: "receipt", id })}
                  />
                ))}
              />
            </Fold>
          )
        )
      })}
    </Panel>
  )
  const receiving = view.receivers.length > 0 && (
    <Panel key="receiving">
      <PanelHeader
        title={t("manager.month.receiving")}
        note={t("manager.month.sentOf", {
          sent: view.receivers.length - unsent.length,
          total: view.receivers.length,
        })}
        dot={STANDING_DOT.turn}
      />
      <ShortList
        key={month}
        items={view.receivers.map((r) => (
          <ReceiverRow
            key={`${r.membershipId}-${r.month}`}
            receiver={r}
            monthName={
              r.month === month ? null : formatMonthName(monthOf(r.month))
            }
            canSend={active && view.phase !== "future"}
            receipt={pendingReceipt(r.membershipId)}
            onOpen={() => setOpen({ sheet: "member", id: r.membershipId })}
            onReceipt={(id) => setOpen({ sheet: "receipt", id })}
            onTransfer={() => setOpen({ sheet: "transfer", recipient: r })}
          />
        ))}
      />
    </Panel>
  )

  return (
    <div className="flex flex-col gap-3">
      <CircleHeader
        name={circle.name}
        onInfo={() => setOpen({ sheet: "info" })}
      >
        {month === focus ? (
          <FocusPill detail={detail} />
        ) : (
          <Button
            variant="outline"
            className="h-11 rounded-xl px-3"
            onClick={() => goTo(focus)}
          >
            {t("manager.month.backToNow")}
          </Button>
        )}
      </CircleHeader>

      <div className="grid gap-3 md:grid-cols-2 md:items-start">
        <section className="flex flex-col gap-4 rounded-2xl border bg-card p-4 pt-2 md:sticky md:top-20">
          <MonthSwitch
            label={formatMonth(monthOf(month))}
            note={t("manager.month.of", {
              index: month,
              total: circle.durationMonths,
            })}
            onPrevious={month > 1 ? () => goTo(month - 1) : null}
            onNext={
              month < circle.durationMonths ? () => goTo(month + 1) : null
            }
          />
          <StatusRing
            groups={ringGroups.map((id) => ({
              id,
              weight: inGroup(id).reduce((n, m) => n + m.member.shareCount, 0),
              className: STANDING_STROKE[id],
            }))}
            selected={selected}
            onSelect={select}
          >
            {selected ? (
              <RingCenter
                label={t(`manager.month.group.${selected}`)}
                value={formatNumber(
                  selected === "turn"
                    ? view.receivers
                        .filter((r) =>
                          selectedMembers.some(
                            (m) => m.member.membershipId === r.membershipId
                          )
                        )
                        .reduce((total, r) => total + r.amount, 0)
                    : sum(selectedMembers)
                )}
                note={count("member", selectedMembers.length)}
                noteClassName={STANDING_TEXT[selected]}
              />
            ) : (
              monthCenter()
            )}
          </StatusRing>
          {mainAction()}
        </section>

        <div className="flex min-w-0 flex-col gap-3">
          {sending ? [receiving, paying] : [paying, receiving]}
          <Panel>
            <Fold
              label={t("manager.turns.list")}
              value={count("month", circle.durationMonths)}
              strong
              open={folds.has("turns")}
              onToggle={() => toggle("turns")}
            >
              <TurnList
                detail={detail}
                onChange={(share) => setOpen({ sheet: "turn", share })}
              />
            </Fold>
          </Panel>
        </div>
      </div>

      <InfoSheet
        detail={detail}
        open={open?.sheet === "info"}
        onClose={close}
      />
      <MemberSheet
        member={
          open?.sheet === "member"
            ? (focused.members.find((m) => m.member.membershipId === open.id) ??
              null)
            : null
        }
        detail={detail}
        payments={payments}
        onClose={close}
        onReceipt={(p) => setOpen({ sheet: "receipt", id: p.id })}
      />
      <ReceiptSheet
        payment={
          open?.sheet === "receipt"
            ? (payments.find((p) => p.id === open.id) ?? null)
            : null
        }
        onClose={close}
      />
      <TransferSheet
        recipient={open?.sheet === "transfer" ? open.recipient : null}
        onClose={close}
      />
      <TurnSheet
        share={open?.sheet === "turn" ? open.share : null}
        detail={detail}
        onClose={close}
      />
    </div>
  )

  /** The month's one number, with what is still missing under it. */
  function monthCenter() {
    if (view.phase === "future") {
      return (
        <RingCenter
          label={t("manager.month.notStarted")}
          value={formatNumber(view.expected)}
          note={t("manager.month.willArrive")}
        />
      )
    }
    const missing = t("manager.overview.remaining", {
      amount: formatNumber(view.owed),
    })
    if (view.phase === "past") {
      return (
        <RingCenter
          label={t("manager.month.receivedIn", {
            month: formatMonthName(monthOf(month)),
          })}
          value={formatNumber(view.collected)}
          note={view.owed > 0 ? missing : t("manager.month.complete")}
          noteClassName={
            view.owed > 0 ? STANDING_TEXT.late : STANDING_TEXT.paid
          }
        />
      )
    }
    const toSend = unsent.reduce((total, r) => total + r.amount, 0)
    return (
      <RingCenter
        label={t("manager.overview.balance")}
        value={formatNumber(view.balance)}
        note={
          view.owed > 0
            ? missing
            : toSend > 0
              ? t("manager.month.toSend", { amount: formatNumber(toSend) })
              : t("manager.month.complete")
        }
        noteClassName={
          view.owed > 0
            ? STANDING_TEXT.due
            : toSend > 0
              ? STANDING_TEXT.turn
              : STANDING_TEXT.paid
        }
      />
    )
  }

  /** The next step, or the one for the selected color. */
  function mainAction() {
    const idle = (label: string, Icon = CheckIcon) => (
      <Button className="h-12 w-full rounded-xl text-base" disabled>
        <Icon />
        {label}
      </Button>
    )
    if (view.phase === "future" && month > currentMonth) {
      return idle(
        t("manager.month.opens", {
          date: formatDayMonth(collectionWindow(monthOf(month)).opens),
        }),
        CalendarIcon
      )
    }
    if (!active) return idle(t("manager.circles.ended"))
    const receipt = pendingReceipt()
    const late = inGroup("late").map((m) => m.member)
    const due = inGroup("due").map((m) => m.member)
    const review = (
      <Button
        className="h-12 w-full rounded-xl text-base"
        onClick={() => receipt && setOpen({ sheet: "receipt", id: receipt.id })}
      >
        <ReceiptIcon />
        {t("manager.payouts.review")}
      </Button>
    )
    if (selected === "late" || selected === "due") {
      return (
        <RemindGroup
          circleId={circle.id}
          members={selected === "late" ? late : due}
          group={selected}
        />
      )
    }
    if (selected === "review" && receipt) return review
    if (selected === "paid" || selected === "upcoming")
      return idle(t("manager.month.nothingHere"))
    if (selected !== "turn" && late.length + due.length > 0) {
      return (
        <RemindGroup
          circleId={circle.id}
          members={[...late, ...due]}
          group="all"
        />
      )
    }
    if (selected !== "turn" && inGroup("review").length > 0 && receipt)
      return review
    const next = unsent.find((r) => !r.needsReview)
    if (next) {
      return (
        <Button
          className="h-12 w-full rounded-xl text-base"
          onClick={() => setOpen({ sheet: "transfer", recipient: next })}
        >
          <SendIcon />
          <span className="truncate">
            {t("manager.month.transferTo", {
              amount: formatNumber(next.amount),
              name: next.name,
            })}
          </span>
        </Button>
      )
    }
    if (allPaidOut(detail)) return <CompleteButton circleId={circle.id} />
    return idle(t("manager.month.nothingNow"))
  }
}

function MonthSwitch({
  label,
  note,
  onPrevious,
  onNext,
}: {
  label: string
  note: string
  onPrevious: (() => void) | null
  onNext: (() => void) | null
}) {
  const t = useT()
  const locale = useLocale()
  const [Previous, Next] =
    locale === "ar"
      ? [ChevronRightIcon, ChevronLeftIcon]
      : [ChevronLeftIcon, ChevronRightIcon]
  return (
    <div className="flex items-center justify-between">
      <Button
        variant="ghost"
        size="icon"
        className="size-11"
        aria-label={t("manager.month.previous")}
        disabled={onPrevious === null}
        onClick={() => onPrevious?.()}
      >
        <Previous className="size-5" />
      </Button>
      <div aria-live="polite" className="flex flex-col text-center">
        <span className="font-semibold">{label}</span>
        <span className="text-sm text-muted-foreground tabular-nums">
          {note}
        </span>
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="size-11"
        aria-label={t("manager.month.next")}
        disabled={onNext === null}
        onClick={() => onNext?.()}
      >
        <Next className="size-5" />
      </Button>
    </div>
  )
}

/** Days left to pay, or that the window closed / the circle ended. */
function FocusPill({ detail }: { detail: CircleDetail }) {
  const t = useT()
  const count = useCount()
  const { circle, currentMonth, collectionOpen, daysLeft, stage } = detail
  if (circle.status === "completed" || currentMonth > circle.durationMonths)
    return <Pill tone="muted">{t("manager.circles.ended")}</Pill>
  if (stage === "complete")
    return <Pill tone="ok">{t("manager.month.complete")}</Pill>
  if (stage === "paying")
    return <Pill tone="gold">{t("manager.month.timeToSend")}</Pill>
  if (currentMonth < 1)
    return <Pill tone="muted">{t("manager.month.notStarted")}</Pill>
  if (!collectionOpen)
    return <Pill tone="late">{t("manager.month.windowClosed")}</Pill>
  return (
    <Pill tone="due">
      {daysLeft === 0
        ? t("manager.month.lastDay")
        : t("manager.month.daysLeft", { days: count("day", daysLeft) })}
    </Pill>
  )
}

function ShortList({ items }: { items: React.ReactNode[] }) {
  const t = useT()
  const [all, setAll] = useState(items.length <= SHORT_LIST)
  return (
    <div className="divide-y">
      {all ? items : items.slice(0, SHORT_LIST - 1)}
      {!all && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="min-h-12 w-full font-semibold text-primary outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
        >
          {t("manager.month.showAll", { count: items.length })}
        </button>
      )}
    </div>
  )
}

function PayerRow({
  payer: { member, standing, amount, lateSince },
  detail: { circle },
  receipt,
  onOpen,
  onReceipt,
}: {
  payer: MonthMember
  detail: CircleDetail
  receipt: ReviewPayment | undefined
  onOpen: () => void
  onReceipt: (paymentId: string) => void
}) {
  const t = useT()
  const formatMoney = useFormatMoney()
  const formatMonthName = useFormatMonthName()
  const owes = standing === "late" || standing === "due"
  return (
    <PersonRow
      name={member.name}
      note={
        formatMoney(amount) +
        (lateSince === null
          ? ""
          : ` · ${t("manager.overview.lateSince", {
              month: formatMonthName(
                calendarMonth(circle.startMonth, lateSince)
              ),
            })}`)
      }
      noteClassName={owes ? STANDING_TEXT[standing] : undefined}
      onOpen={onOpen}
    >
      {receipt && standing !== "paid" ? (
        <Button
          className="h-11 rounded-xl px-3"
          onClick={() => onReceipt(receipt.id)}
        >
          {t("manager.month.review")}
        </Button>
      ) : (
        owes &&
        circle.status === "active" && (
          <RemindButton circleId={circle.id} member={member} />
        )
      )}
      {standing === "paid" && (
        <Pill tone="ok">{t("manager.member.state.paid")}</Pill>
      )}
    </PersonRow>
  )
}

function ReceiverRow({
  receiver: r,
  monthName,
  canSend,
  receipt,
  onOpen,
  onReceipt,
  onTransfer,
}: {
  receiver: MonthReceiver
  /** Set for an earlier month's payout that is still open. */
  monthName: string | null
  canSend: boolean
  receipt: ReviewPayment | undefined
  onOpen: () => void
  onReceipt: (paymentId: string) => void
  onTransfer: () => void
}) {
  const t = useT()
  const formatMoney = useFormatMoney()
  const formatDate = useFormatDate()
  const note = r.sentAt
    ? t("manager.payouts.sentAt", { date: formatDate(r.sentAt) })
    : r.contribution === "deducted"
      ? t("manager.month.deducted")
      : r.contribution === "paid"
        ? t("manager.payouts.paid")
        : t("manager.payouts.mustPay")
  return (
    <PersonRow
      name={r.name}
      note={
        <>
          {[formatMoney(r.amount), monthName, note].filter(Boolean).join(" · ")}
          {canSend && !r.sentAt && !r.funded && (
            <span className="block text-amber-700 dark:text-amber-400">
              {t("manager.month.notEnough")}
            </span>
          )}
        </>
      }
      onOpen={onOpen}
    >
      {r.proofPath && (
        <Button variant="ghost" className="h-11 rounded-xl px-2" asChild>
          <a
            href={`/api/files/${r.proofPath}`}
            target="_blank"
            rel="noreferrer"
          >
            {t("manager.payouts.viewProof")}
          </a>
        </Button>
      )}
      {r.sentAt ? (
        <Pill tone="ok">{t("manager.payouts.sentDone")}</Pill>
      ) : (
        canSend &&
        (r.needsReview && receipt ? (
          <Button
            variant="outline"
            className="h-11 rounded-xl px-3"
            onClick={() => onReceipt(receipt.id)}
          >
            {t("manager.payouts.review")}
          </Button>
        ) : (
          <Button
            variant={r.funded ? "default" : "outline"}
            className="h-11 rounded-xl px-4"
            onClick={onTransfer}
          >
            {t("manager.payouts.transfer")}
          </Button>
        ))
      )}
    </PersonRow>
  )
}

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { cn } from "cn"

import { BottomSheet } from "@/components/bottom-sheet"
import {
  useCount,
  useFormatDate,
  useFormatMoney,
  useFormatMonthName,
  useLocale,
  useT,
} from "@/i18n"
import type { MonthMember } from "@/lib/circle-month"
import { calendarMonth } from "@/server/domain"
import type { MonthState } from "@/server/domain"
import type { CircleDetail } from "@/server/manager/circles"
import type { ReviewPayment } from "@/server/manager/payments"

import { ContactButtons } from "./contact-buttons"
import { PaymentResult } from "./receipt-sheet"
import { RemindButton } from "./remind"
import { STANDING_TEXT } from "./status-ring"

const CELL_CLASS: Record<MonthState, string> = {
  paid: "bg-success/15 text-emerald-800 dark:text-success",
  deducted: "bg-amber-400/20 text-amber-800 dark:text-amber-400",
  due: "bg-unpaid/15 text-orange-800 dark:text-unpaid",
  overdue: "bg-destructive/15 text-destructive",
  upcoming: "bg-muted text-muted-foreground",
}

/** One member's whole circle: what they owe, every month, every receipt. */
export function MemberSheet({
  member: m,
  detail,
  payments,
  onClose,
  onReceipt,
}: {
  /** As they stand in the month being collected. */
  member: MonthMember | null
  detail: CircleDetail
  payments: ReviewPayment[]
  onClose: () => void
  onReceipt: (payment: ReviewPayment) => void
}) {
  const t = useT()
  const count = useCount()
  const formatMoney = useFormatMoney()
  return (
    <BottomSheet
      open={m !== null}
      onClose={onClose}
      title={m && <bdi>{m.member.name}</bdi>}
      description={
        m &&
        t("manager.overview.memberSummary", {
          slots: count("slot", m.member.shareCount),
          amount: formatMoney(m.member.monthlyDue),
        })
      }
    >
      {m && (
        <MemberDetails
          member={m}
          detail={detail}
          payments={payments.filter(
            (p) => p.membershipId === m.member.membershipId
          )}
          onReceipt={onReceipt}
        />
      )}
    </BottomSheet>
  )
}

function MemberDetails({
  member: { member, standing, amount, lateSince },
  detail: { circle, shares },
  payments,
  onReceipt,
}: {
  member: MonthMember
  detail: CircleDetail
  payments: ReviewPayment[]
  onReceipt: (payment: ReviewPayment) => void
}) {
  const t = useT()
  const locale = useLocale()
  const formatMoney = useFormatMoney()
  const formatDate = useFormatDate()
  const formatMonthName = useFormatMonthName()
  const NextIcon = locale === "ar" ? ChevronLeftIcon : ChevronRightIcon
  const monthName = (month: number) =>
    formatMonthName(calendarMonth(circle.startMonth, month))
  const turns = new Set(
    shares
      .filter((s) => s.membershipId === member.membershipId)
      .map((s) => s.payoutMonth)
  )
  const owes = standing === "late" || standing === "due"
  return (
    <div className="flex flex-col gap-4">
      <ContactButtons phone={member.phone} />
      {owes && (
        <div className="flex items-center gap-3 rounded-2xl bg-muted p-3 ps-4">
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-muted-foreground">
              {t("manager.member.owes")}
            </span>
            <span
              className={cn(
                "text-2xl font-bold tabular-nums",
                STANDING_TEXT[standing]
              )}
            >
              {formatMoney(amount)}
            </span>
            {lateSince !== null && (
              <span className="text-muted-foreground">
                {t("manager.overview.lateSince", {
                  month: monthName(lateSince),
                })}
              </span>
            )}
          </div>
          {circle.status === "active" && (
            <RemindButton circleId={circle.id} member={member} />
          )}
        </div>
      )}

      <ol className="grid grid-cols-4 gap-1.5">
        {member.states.map((state, i) => {
          const turn = turns.has(i + 1)
          return (
            <li
              key={i}
              className={cn(
                "flex min-w-0 flex-col items-center rounded-xl px-1 py-1.5 text-center text-xs",
                CELL_CLASS[turn && state === "upcoming" ? "deducted" : state]
              )}
            >
              <span className="max-w-full truncate font-semibold">
                {monthName(i + 1)}
              </span>
              <span>
                {turn
                  ? t("manager.member.receives")
                  : t(`manager.member.state.${state}`)}
              </span>
            </li>
          )
        })}
      </ol>

      <section className="flex flex-col gap-2">
        <h3 className="font-semibold">{t("manager.member.receipts")}</h3>
        {payments.length === 0 ? (
          <p className="text-muted-foreground">
            {t("manager.member.noReceipts")}
          </p>
        ) : (
          <ul className="divide-y overflow-hidden rounded-2xl border">
            {payments.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => onReceipt(p)}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-start outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="tabular-nums">
                      <span className="font-semibold">
                        {formatMoney(p.amount)}
                      </span>
                      <span className="text-muted-foreground">
                        {" · "}
                        {formatDate(p.submittedAt)}
                      </span>
                    </span>
                    <PaymentResult payment={p} />
                  </span>
                  <NextIcon className="size-5 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

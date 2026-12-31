import { cn } from "cn"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { useFormatMonth, useT } from "@/i18n"
import { calendarMonth } from "@/server/domain"
import type { CircleDetail } from "@/server/manager/circles"

import { PayoutCard, recipientsOf } from "./payout-card"

export function PayoutsTab({ detail }: { detail: CircleDetail }) {
  const t = useT()
  const { circle, currentMonth } = detail

  if (circle.status === "draft") {
    return (
      <Alert>
        <AlertDescription>{t("manager.payouts.draftHint")}</AlertDescription>
      </Alert>
    )
  }
  const months = Array.from({ length: circle.durationMonths }, (_, i) => i + 1)
  const sections = [
    { title: null, months: months.filter((m) => m >= currentMonth) },
    {
      title: t("manager.payouts.past"),
      months: months.filter((m) => m < currentMonth),
    },
  ].filter((section) => section.months.length > 0)

  return (
    <div className="flex flex-col gap-5">
      {sections.map((section) => (
        <div key={section.title ?? "upcoming"} className="flex flex-col gap-5">
          {section.title && (
            <h2 className="mt-2 text-sm font-medium text-muted-foreground">
              {section.title}
            </h2>
          )}
          {section.months.map((month) => (
            <PayoutMonth key={month} month={month} detail={detail} />
          ))}
        </div>
      ))}
    </div>
  )
}

function PayoutMonth({
  month,
  detail,
}: {
  month: number
  detail: CircleDetail
}) {
  const t = useT()
  const formatMonth = useFormatMonth()
  const { circle, currentMonth, shares } = detail
  const isCurrent = month === currentMonth
  const recipients = recipientsOf(shares, month)

  return (
    <section className="flex flex-col gap-2">
      <h3
        className={cn(
          "flex items-center gap-2 text-sm font-semibold",
          !isCurrent && "text-muted-foreground"
        )}
      >
        {formatMonth(calendarMonth(circle.startMonth, month))}
        {isCurrent && <Badge>{t("manager.schedule.now")}</Badge>}
      </h3>
      {recipients.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {t("manager.payouts.emptyMonth")}
        </p>
      )}
      <div className="grid gap-2 md:grid-cols-2">
        {recipients.map((r) => (
          <PayoutCard
            key={r.membershipId}
            recipient={r}
            circleId={circle.id}
            month={month}
            showHistory
          />
        ))}
      </div>
    </section>
  )
}

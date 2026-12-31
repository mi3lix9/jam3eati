import { Link } from "@tanstack/react-router"

import { useFormatDayMonth, useFormatMonthName, useT } from "@/i18n"
import { calendarMonth, collectionWindow } from "@/server/domain"
import type { CircleDetail } from "@/server/manager/circles"

import { PayoutCard, recipientsOf } from "./payout-card"

/**
 * What the circle opens on once everyone who owes this month has paid: who to
 * transfer to and how much, nothing else. "All details" is the overview.
 */
export function PayoutStage({ detail }: { detail: CircleDetail }) {
  const t = useT()
  const formatMonthName = useFormatMonthName()
  const formatDayMonth = useFormatDayMonth()
  const { circle, currentMonth, shares, stage } = detail
  const month = formatMonthName(calendarMonth(circle.startMonth, currentMonth))
  const subtitle =
    stage === "paying"
      ? t("manager.payouts.stagePaid")
      : currentMonth < circle.durationMonths
        ? t("manager.payouts.nextOpens", {
            date: formatDayMonth(
              collectionWindow(
                calendarMonth(circle.startMonth, currentMonth + 1)
              ).opens
            ),
          })
        : null

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-3">
      <div className="mb-1 flex flex-col gap-0.5">
        <h1 className="text-2xl font-bold">
          {t(
            stage === "paying"
              ? "manager.payouts.stageTitle"
              : "manager.payouts.doneTitle",
            { month }
          )}
        </h1>
        <p className="text-sm text-muted-foreground">
          {circle.name}
          {subtitle && ` · ${subtitle}`}
        </p>
      </div>
      {recipientsOf(shares, currentMonth).map((r) => (
        <PayoutCard
          key={r.membershipId}
          recipient={r}
          circleId={circle.id}
          month={currentMonth}
        />
      ))}
      <Link
        to="/manager/circles/$circleId"
        params={{ circleId: circle.id }}
        search={{ tab: "overview" }}
        className="inline-flex min-h-11 items-center self-center text-sm text-muted-foreground underline underline-offset-4"
      >
        {t("manager.payouts.allDetails")}
      </Link>
    </div>
  )
}

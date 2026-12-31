import { useRouter } from "@tanstack/react-router"
import { toast } from "sonner"

import { BottomSheet } from "@/components/bottom-sheet"
import { Button } from "@/components/ui/button"
import { useCount, useFormatMoney, useFormatMonth, useT } from "@/i18n"
import type { CircleDetail } from "@/server/manager/circles"
import { completeCircle } from "@/server/manager/circles"

import { CircleStatusBadge, ConfirmAction } from "./shared"

/** The circle's fixed numbers, and ending it. */
export function InfoSheet({
  detail,
  open,
  onClose,
}: {
  detail: CircleDetail
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const count = useCount()
  const formatMoney = useFormatMoney()
  const formatMonth = useFormatMonth()
  const { circle, calculator } = detail
  const rows = [
    [t("manager.create.amount"), formatMoney(circle.baseAmount)],
    [t("manager.calc.payoutPerSlot"), formatMoney(calculator.payoutPerSlot)],
    [t("manager.calc.totalSlots"), count("slot", calculator.totalSlots)],
    [t("manager.create.slotsPerMonth"), String(circle.slotsPerMonth)],
    [
      t("manager.calc.monthlyCollection"),
      formatMoney(calculator.monthlyCollection),
    ],
    [t("manager.info.first"), formatMonth(circle.startMonth)],
    [t("manager.calc.endMonth"), formatMonth(calculator.endMonth)],
    [
      t("manager.create.limit"),
      circle.maxSlotsPerPerson === null
        ? t("manager.info.noLimit")
        : count("slot", circle.maxSlotsPerPerson),
    ],
  ]
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={
        <span className="flex flex-wrap items-center gap-2">
          <bdi>{circle.name}</bdi>
          <CircleStatusBadge status={circle.status} />
        </span>
      }
    >
      <dl className="divide-y">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-2.5">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-end font-semibold tabular-nums">
              <bdi>{value}</bdi>
            </dd>
          </div>
        ))}
      </dl>
      {circle.status === "active" &&
        (allPaidOut(detail) ? (
          <CompleteButton circleId={circle.id} />
        ) : (
          <p className="text-muted-foreground">{t("manager.info.endHint")}</p>
        ))}
    </BottomSheet>
  )
}

export function allPaidOut({ shares }: CircleDetail): boolean {
  return shares.length > 0 && shares.every((s) => s.payout !== null)
}

export function CompleteButton({ circleId }: { circleId: string }) {
  const t = useT()
  const router = useRouter()
  return (
    <ConfirmAction
      trigger={
        <Button className="h-12 w-full rounded-xl text-base">
          {t("manager.schedule.complete")}
        </Button>
      }
      title={t("manager.schedule.complete")}
      description={t("manager.schedule.completeConfirm")}
      confirmLabel={t("manager.schedule.complete")}
      onConfirm={async () => {
        await completeCircle({ data: { circleId } })
        toast.success(t("manager.schedule.completed"))
        await router.invalidate()
      }}
    />
  )
}

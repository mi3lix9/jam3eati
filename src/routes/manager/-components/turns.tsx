import { useState } from "react"
import { useRouter } from "@tanstack/react-router"
import { ArrowLeftRightIcon, Trash2Icon } from "lucide-react"
import { cn } from "cn"
import { toast } from "sonner"

import { BottomSheet } from "@/components/bottom-sheet"
import { Button } from "@/components/ui/button"
import { useFormatMonth, useFormatShortMonth, useT } from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import type { CircleDetail, CircleShare } from "@/server/manager/circles"
import { assignShare, removeShare, swapShares } from "@/server/manager/circles"

import { Pill } from "./panel"
import { ConfirmAction } from "./shared"

/** A share can change month: not sent, and its month has not passed. */
export function canChangeTurn(
  { circle, currentMonth }: CircleDetail,
  share: CircleShare
): boolean {
  if (share.payout || circle.status === "completed") return false
  return (
    circle.status === "draft" ||
    share.payoutMonth === null ||
    share.payoutMonth >= currentMonth
  )
}

/** Every month with who receives; tapping an open one changes the turn. */
export function TurnList({
  detail,
  onChange,
}: {
  detail: CircleDetail
  onChange: (share: CircleShare) => void
}) {
  const t = useT()
  const formatShortMonth = useFormatShortMonth()
  const { circle, currentMonth, shares, availability } = detail
  const draft = circle.status === "draft"
  return (
    <ol className="divide-y">
      {availability.map((m) => {
        const holders = shares.filter((s) => s.payoutMonth === m.month)
        const past = !draft && m.month < currentMonth
        const now = !draft && m.month === currentMonth
        return (
          <li
            key={m.month}
            className={cn(
              "flex gap-3 px-4 py-1.5",
              past && "text-muted-foreground"
            )}
          >
            <span className="flex min-h-11 w-20 shrink-0 items-center font-semibold">
              {formatShortMonth(m.calendarMonth)}
            </span>
            <ul className="min-w-0 flex-1">
              {holders.map((s) => (
                <li key={s.id}>
                  {canChangeTurn(detail, s) ? (
                    <button
                      type="button"
                      onClick={() => onChange(s)}
                      aria-label={t("manager.turns.changeFor", {
                        name: s.memberName,
                      })}
                      className="flex min-h-11 w-full items-center gap-2 rounded-lg text-start outline-none hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <bdi className="min-w-0 flex-1 truncate">
                        {s.memberName}
                      </bdi>
                      {s.membershipStatus === "pending" && (
                        <Pill tone="gold">
                          {t("manager.slots.pendingShort")}
                        </Pill>
                      )}
                      <ArrowLeftRightIcon className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                  ) : (
                    <span className="flex min-h-11 items-center gap-2">
                      <bdi className="min-w-0 flex-1 truncate">
                        {s.memberName}
                      </bdi>
                      {s.payout && (
                        <Pill tone="ok">{t("manager.payouts.sentDone")}</Pill>
                      )}
                    </span>
                  )}
                </li>
              ))}
              {m.free > 0 && (
                <li className="flex min-h-11 items-center text-muted-foreground">
                  {t("manager.turns.free", { count: m.free })}
                </li>
              )}
            </ul>
            {now && (
              <span className="flex min-h-11 items-center">
                <Pill tone="gold">{t("manager.schedule.now")}</Pill>
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/** Move a share to a free month, or trade months with someone. */
export function TurnSheet({
  share,
  detail,
  onClose,
}: {
  share: CircleShare | null
  detail: CircleDetail
  onClose: () => void
}) {
  const t = useT()
  const formatMonth = useFormatMonth()
  const month = share?.payoutMonth && detail.availability[share.payoutMonth - 1]
  return (
    <BottomSheet
      open={share !== null}
      onClose={onClose}
      title={share && t("manager.turns.title", { name: share.memberName })}
      description={
        share &&
        (month
          ? t("manager.slots.moveFrom", {
              month: formatMonth(month.calendarMonth),
            })
          : t("manager.slots.moveDescription"))
      }
    >
      {share && <TurnOptions share={share} detail={detail} onDone={onClose} />}
    </BottomSheet>
  )
}

function TurnOptions({
  share,
  detail,
  onDone,
}: {
  share: CircleShare
  detail: CircleDetail
  onDone: () => void
}) {
  const t = useT()
  const router = useRouter()
  const formatMonth = useFormatMonth()
  const [busy, setBusy] = useState(false)
  const { circle, currentMonth, shares, availability } = detail
  const draft = circle.status === "draft"
  const months = availability.filter(
    (m) => m.month !== share.payoutMonth && (draft || m.month >= currentMonth)
  )
  const free = months.filter((m) => m.free > 0)
  const trades =
    share.payoutMonth === null
      ? []
      : months.flatMap((m) =>
          shares
            .filter(
              (s) =>
                s.payoutMonth === m.month &&
                s.membershipId !== share.membershipId &&
                canChangeTurn(detail, s)
            )
            .map((s) => ({ share: s, calendarMonth: m.calendarMonth }))
        )

  async function change(action: () => Promise<unknown>, done: string) {
    setBusy(true)
    try {
      await action()
      toast.success(done)
      onDone()
      await router.invalidate()
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const row =
    "flex min-h-13 w-full items-center gap-3 px-4 py-2 text-start transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset disabled:opacity-50"

  return (
    <div className="flex flex-col gap-4">
      {free.length === 0 && trades.length === 0 && (
        <p className="text-muted-foreground">{t("manager.slots.noTargets")}</p>
      )}
      {free.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="font-semibold">{t("manager.turns.freeMonths")}</h3>
          <ul className="divide-y overflow-hidden rounded-2xl border">
            {free.map((m) => (
              <li key={m.month}>
                <button
                  type="button"
                  className={row}
                  disabled={busy}
                  onClick={() =>
                    change(
                      () =>
                        assignShare({
                          data: { shareId: share.id, month: m.month },
                        }),
                      t("manager.slots.moved")
                    )
                  }
                >
                  <span className="flex-1 font-medium">
                    {formatMonth(m.calendarMonth)}
                  </span>
                  <span className="text-muted-foreground">
                    {t("manager.turns.free", { count: m.free })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {trades.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="font-semibold">{t("manager.turns.swapWith")}</h3>
          <ul className="divide-y overflow-hidden rounded-2xl border">
            {trades.map(({ share: other, calendarMonth }) => (
              <li key={other.id}>
                <ConfirmAction
                  trigger={
                    <button type="button" className={row} disabled={busy}>
                      <bdi className="min-w-0 flex-1 truncate font-medium">
                        {other.memberName}
                      </bdi>
                      <span className="shrink-0 text-muted-foreground">
                        {formatMonth(calendarMonth)}
                      </span>
                      <ArrowLeftRightIcon className="size-4 shrink-0 text-primary" />
                    </button>
                  }
                  title={t("manager.turns.swapTitle")}
                  description={t("manager.turns.swapDescription", {
                    a: share.memberName,
                    aMonth: formatMonth(calendarMonth),
                    b: other.memberName,
                    bMonth: formatMonth(
                      availability[(share.payoutMonth ?? 1) - 1].calendarMonth
                    ),
                  })}
                  confirmLabel={t("manager.turns.swap")}
                  onConfirm={async () => {
                    await swapShares({
                      data: { shareId: share.id, withShareId: other.id },
                    })
                    toast.success(t("manager.turns.swapped"))
                    onDone()
                    await router.invalidate()
                  }}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
      {draft && (
        <ConfirmAction
          trigger={
            <Button
              variant="ghost"
              className="h-12 rounded-xl text-destructive hover:text-destructive"
              disabled={busy}
            >
              <Trash2Icon />
              {t("manager.slots.remove")}
            </Button>
          }
          title={t("manager.slots.removeTitle")}
          description={t("manager.slots.removeDescription", {
            name: share.memberName,
          })}
          confirmLabel={t("manager.slots.remove")}
          destructive
          onConfirm={async () => {
            await removeShare({ data: { shareId: share.id } })
            toast.success(t("manager.slots.removed"))
            onDone()
            await router.invalidate()
          }}
        />
      )}
    </div>
  )
}

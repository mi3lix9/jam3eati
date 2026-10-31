import { useState } from "react"
import { useRouter } from "@tanstack/react-router"
import {
  ArrowLeftRightIcon,
  EllipsisVerticalIcon,
  PlayIcon,
  Trash2Icon,
} from "lucide-react"
import { cn } from "cn"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useCount, useFormatMonth, useT } from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import type { CircleDetail, CircleShare } from "@/server/manager/circles"
import {
  activateCircle,
  assignShare,
  completeCircle,
  removeShare,
} from "@/server/manager/circles"

import { ConfirmAction, SlotFillBar } from "./shared"

/** Members holding slots without a month (added by hand), with those slots. */
interface UnassignedGroup {
  membershipId: string
  name: string
  shareIds: string[]
}

export function SlotsTab({ detail }: { detail: CircleDetail }) {
  const t = useT()
  const router = useRouter()
  const { circle, currentMonth, shares, availability } = detail
  const [busy, setBusy] = useState(false)
  const [moving, setMoving] = useState<CircleShare | null>(null)
  const [removing, setRemoving] = useState<CircleShare | null>(null)

  const groups: UnassignedGroup[] = []
  for (const s of shares) {
    if (s.payoutMonth !== null) continue
    const group = groups.find((g) => g.membershipId === s.membershipId)
    if (group) group.shareIds.push(s.id)
    else
      groups.push({
        membershipId: s.membershipId,
        name: s.memberName,
        shareIds: [s.id],
      })
  }

  /** Month can change: not completed, and not in the past on an active circle. */
  function monthOpen(month: number): boolean {
    if (circle.status === "completed") return false
    return circle.status === "draft" || month >= currentMonth
  }

  async function assign(shareId: string, month: number | null) {
    setBusy(true)
    try {
      await assignShare({ data: { shareId, month } })
      await router.invalidate()
      return true
    } catch (err) {
      toast.error(errorMessage(t, err))
      return false
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <BoardSummary detail={detail} unassigned={groups.length} />

      {groups.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-warning/10 px-4 py-3 text-sm">
          <span className="font-medium">
            {t("manager.schedule.unassigned")}:
          </span>
          {groups.map((g) => (
            <Badge
              key={g.membershipId}
              variant="outline"
              className="h-6 bg-card"
            >
              {g.name} × {g.shareIds.length}
            </Badge>
          ))}
        </div>
      )}

      <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {availability.map((m) => (
          <MonthCard
            key={m.month}
            detail={detail}
            month={m.month}
            yearMonth={m.calendarMonth}
            holders={shares.filter((s) => s.payoutMonth === m.month)}
            groups={groups}
            open={monthOpen(m.month)}
            busy={busy}
            onAssign={assign}
            onMove={setMoving}
            onRemove={setRemoving}
          />
        ))}
      </ul>

      <MoveDialog
        detail={detail}
        share={moving}
        monthOpen={monthOpen}
        busy={busy}
        onClose={() => setMoving(null)}
        onMove={async (month) => {
          if (moving && (await assign(moving.id, month))) {
            toast.success(t("manager.slots.moved"))
            setMoving(null)
          }
        }}
      />

      <AlertDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("manager.slots.removeTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("manager.slots.removeDescription", {
                name: removing?.memberName ?? "",
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={async (event) => {
                event.preventDefault()
                if (!removing) return
                setBusy(true)
                try {
                  await removeShare({ data: { shareId: removing.id } })
                  toast.success(t("manager.slots.removed"))
                  setRemoving(null)
                  await router.invalidate()
                } catch (err) {
                  toast.error(errorMessage(t, err))
                } finally {
                  setBusy(false)
                }
              }}
            >
              {t("manager.slots.remove")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

/** Fill meter, legend, and the activate / complete action with what still blocks it. */
function BoardSummary({
  detail,
  unassigned,
}: {
  detail: CircleDetail
  unassigned: number
}) {
  const t = useT()
  const router = useRouter()
  const count = useCount()
  const { circle, shares } = detail
  const approved = shares.filter(
    (s) => s.membershipStatus === "approved" && s.payoutMonth !== null
  ).length
  const pending = shares.filter((s) => s.membershipStatus === "pending").length
  const free = detail.availability.reduce((n, m) => n + m.free, 0)
  const ready =
    circle.status === "draft" && free === 0 && pending === 0 && unassigned === 0
  const allPaidOut = shares.length > 0 && shares.every((s) => s.payout !== null)

  const legend = [
    { label: t("manager.slots.approved"), value: approved, dot: "bg-primary" },
    { label: t("manager.slots.pending"), value: pending, dot: "bg-warning" },
    {
      label: t("manager.slots.free"),
      value: free,
      dot: "bg-muted-foreground/30",
    },
  ]

  return (
    <section className="flex flex-col gap-4 rounded-2xl border bg-card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-bold">{t("manager.slots.title")}</h2>
        <span className="text-sm text-muted-foreground tabular-nums">
          {t("manager.slots.filled", {
            taken: approved + pending,
            total: circle.capacity,
          })}
        </span>
      </div>
      <SlotFillBar
        approved={approved}
        pending={pending}
        capacity={circle.capacity}
        className="h-2.5"
      />
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {legend.map((l) => (
          <li key={l.label} className="flex items-center gap-1.5">
            <span className={cn("size-2.5 rounded-full", l.dot)} />
            <span className="text-muted-foreground">{l.label}</span>
            <span className="font-semibold tabular-nums">{l.value}</span>
          </li>
        ))}
      </ul>

      {circle.status === "draft" && (
        <div className="flex flex-col gap-2 border-t pt-4">
          {!ready && (
            <p className="text-sm leading-6 text-muted-foreground">
              {[
                free > 0 &&
                  t("manager.slots.blockFree", { slots: count("slot", free) }),
                pending > 0 &&
                  t("manager.slots.blockPending", {
                    slots: count("slot", pending),
                  }),
                unassigned > 0 && t("manager.slots.blockUnassigned"),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          <ConfirmAction
            trigger={
              <Button className="h-12 rounded-xl text-base" disabled={!ready}>
                <PlayIcon />
                {t("manager.schedule.activate")}
              </Button>
            }
            title={t("manager.schedule.activate")}
            description={t("manager.schedule.activateConfirm")}
            confirmLabel={t("manager.schedule.activate")}
            onConfirm={async () => {
              await activateCircle({ data: { circleId: circle.id } })
              toast.success(t("manager.schedule.activated"))
              await router.invalidate()
            }}
          />
        </div>
      )}
      {circle.status === "active" && allPaidOut && (
        <ConfirmAction
          trigger={
            <Button className="h-12 rounded-xl text-base">
              {t("manager.schedule.complete")}
            </Button>
          }
          title={t("manager.schedule.complete")}
          description={t("manager.schedule.completeConfirm")}
          confirmLabel={t("manager.schedule.complete")}
          onConfirm={async () => {
            await completeCircle({ data: { circleId: circle.id } })
            toast.success(t("manager.schedule.completed"))
            await router.invalidate()
          }}
        />
      )}
    </section>
  )
}

function MonthCard({
  detail,
  month,
  yearMonth,
  holders,
  groups,
  open,
  busy,
  onAssign,
  onMove,
  onRemove,
}: {
  detail: CircleDetail
  month: number
  yearMonth: string
  holders: CircleShare[]
  groups: UnassignedGroup[]
  open: boolean
  busy: boolean
  onAssign: (shareId: string, month: number | null) => Promise<boolean>
  onMove: (share: CircleShare) => void
  onRemove: (share: CircleShare) => void
}) {
  const t = useT()
  const formatMonth = useFormatMonth()
  const { circle } = detail
  const perMonth = circle.slotsPerMonth
  const isCurrent = circle.status !== "draft" && month === detail.currentMonth
  const free = Math.max(perMonth - holders.length, 0)
  const approved = holders.filter(
    (h) => h.membershipStatus === "approved"
  ).length
  const canAdd = open && groups.length > 0 && free > 0
  const draft = circle.status === "draft"

  return (
    <li
      className={cn(
        "flex flex-col gap-3 rounded-2xl border bg-card p-4",
        isCurrent && "ring-2 ring-primary",
        !open && "opacity-75"
      )}
    >
      <div className="flex items-center gap-3">
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums",
            free === 0
              ? "bg-primary text-primary-foreground"
              : "bg-secondary text-secondary-foreground"
          )}
        >
          {month}
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-2 font-bold">
            {formatMonth(yearMonth)}
            {isCurrent && <Badge>{t("manager.schedule.now")}</Badge>}
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {free === 0
              ? t("manager.slots.monthFull")
              : t("manager.slots.monthFree", { free, total: perMonth })}
          </span>
        </div>
        <span dir="ltr" className="text-sm font-semibold tabular-nums">
          {holders.length}/{perMonth}
        </span>
      </div>
      <SlotFillBar
        approved={approved}
        pending={holders.length - approved}
        capacity={perMonth}
        className="h-1.5"
      />

      {holders.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {holders.map((s) => (
            <li
              key={s.id}
              className="flex min-h-11 items-center gap-2 rounded-xl bg-muted/50 ps-3 pe-1"
            >
              <span
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  s.membershipStatus === "approved"
                    ? "bg-primary"
                    : "bg-warning"
                )}
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">
                {s.memberName}
              </span>
              {s.membershipStatus === "pending" && (
                <span className="text-xs text-amber-700 dark:text-warning">
                  {t("manager.slots.pendingShort")}
                </span>
              )}
              {s.payout ? (
                <Badge variant="secondary" className="me-2">
                  {t("manager.schedule.paidOut")}
                </Badge>
              ) : (
                open && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-10"
                        disabled={busy}
                        aria-label={t("manager.slots.actions", {
                          name: s.memberName,
                        })}
                      >
                        <EllipsisVerticalIcon />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-48">
                      <DropdownMenuItem
                        className="min-h-10"
                        onSelect={() => onMove(s)}
                      >
                        <ArrowLeftRightIcon />
                        {t("manager.slots.move")}
                      </DropdownMenuItem>
                      {draft && (
                        <DropdownMenuItem
                          variant="destructive"
                          className="min-h-10"
                          onSelect={() => onRemove(s)}
                        >
                          <Trash2Icon />
                          {t("manager.slots.remove")}
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )
              )}
            </li>
          ))}
        </ul>
      )}

      {free > 0 &&
        free <= 3 &&
        !canAdd &&
        Array.from({ length: free }, (_, i) => (
          <div
            key={i}
            className="flex min-h-11 items-center rounded-xl border border-dashed px-3 text-sm text-muted-foreground"
          >
            {t("manager.schedule.emptySlot")}
          </div>
        ))}

      {canAdd && (
        <Select
          value=""
          disabled={busy}
          onValueChange={(membershipId) => {
            const group = groups.find((g) => g.membershipId === membershipId)
            if (group) void onAssign(group.shareIds[0], month)
          }}
        >
          <SelectTrigger className="h-11! w-full rounded-xl border-dashed">
            <SelectValue placeholder={t("manager.schedule.assign")} />
          </SelectTrigger>
          <SelectContent position="popper">
            {groups.map((g) => (
              <SelectItem
                key={g.membershipId}
                value={g.membershipId}
                className="min-h-10"
              >
                {g.name} ({g.shareIds.length})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </li>
  )
}

/** Pick the month a slot moves to; only months with room are offered. */
function MoveDialog({
  detail,
  share,
  monthOpen,
  busy,
  onClose,
  onMove,
}: {
  detail: CircleDetail
  share: CircleShare | null
  monthOpen: (month: number) => boolean
  busy: boolean
  onClose: () => void
  onMove: (month: number) => Promise<void>
}) {
  const t = useT()
  const formatMonth = useFormatMonth()
  const targets = detail.availability.filter(
    (m) => m.month !== share?.payoutMonth && m.free > 0 && monthOpen(m.month)
  )
  return (
    <Dialog open={share !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {t("manager.slots.moveTitle", { name: share?.memberName ?? "" })}
          </DialogTitle>
          <DialogDescription>
            {share?.payoutMonth
              ? t("manager.slots.moveFrom", {
                  month: formatMonth(
                    detail.availability[share.payoutMonth - 1]?.calendarMonth ??
                      detail.circle.startMonth
                  ),
                })
              : t("manager.slots.moveDescription")}
          </DialogDescription>
        </DialogHeader>
        {targets.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("manager.slots.noTargets")}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {targets.map((m) => (
              <li key={m.month}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onMove(m.month)}
                  className="flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 text-start transition-colors hover:border-primary hover:bg-primary/5 disabled:opacity-50"
                >
                  <span className="flex size-8 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground tabular-nums">
                    {m.month}
                  </span>
                  <span className="flex-1 font-medium">
                    {formatMonth(m.calendarMonth)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t("manager.slots.monthFree", {
                      free: m.free,
                      total: detail.circle.slotsPerMonth,
                    })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}

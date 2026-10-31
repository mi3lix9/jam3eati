import { CheckIcon } from "lucide-react"
import { cn } from "cn"

import { Stepper } from "@/components/stepper"
import { Badge } from "@/components/ui/badge"
import { useFormatMonth, useT } from "@/i18n"
import type { MonthAvailability } from "@/server/domain"

/** month (1-based) → slots picked in that month. */
export type Selection = Record<number, number>

export function selectedCount(selection: Selection): number {
  return Object.values(selection).reduce((n, c) => n + c, 0)
}

/** Flat list for the server: one entry per slot, repeats for several slots in a month. */
export function selectedMonths(selection: Selection): number[] {
  return Object.entries(selection).flatMap(([month, count]) =>
    Array.from({ length: count }, () => Number(month))
  )
}

/** Drops picks that no longer fit the (refreshed) availability. */
export function clampSelection(
  selection: Selection,
  months: MonthAvailability[]
): Selection {
  const next: Selection = {}
  for (const m of months) {
    const count = Math.min(selection[m.month] ?? 0, m.free)
    if (count > 0) next[m.month] = count
  }
  return next
}

/**
 * Every circle month with its free slots. One slot per month: tap the row to
 * pick it. Several: a − n + stepper per month.
 */
export function SlotPicker({
  months,
  slotsPerMonth,
  selection,
  onChange,
  remaining,
  disabled,
}: {
  months: MonthAvailability[]
  slotsPerMonth: number
  selection: Selection
  onChange: (next: Selection) => void
  /** Slots the visitor may still add (max per person); Infinity = no limit. */
  remaining: number
  disabled?: boolean
}) {
  const t = useT()
  const formatMonth = useFormatMonth()

  function set(month: number, count: number) {
    const next = { ...selection }
    if (count > 0) next[month] = count
    else delete next[month]
    onChange(next)
  }

  return (
    <ul className="flex flex-col gap-2">
      {months.map((m) => {
        const picked = selection[m.month] ?? 0
        const full = m.free === 0
        const label = formatMonth(m.calendarMonth)
        const freeLeft = m.free - picked
        // Full rows carry the "Full" badge instead.
        const status = full
          ? null
          : slotsPerMonth === 1
            ? t("public.slots.available")
            : t("public.slots.free", { free: freeLeft, total: slotsPerMonth })
        const canAdd = !disabled && freeLeft > 0 && remaining > 0

        const body = (
          <>
            <span
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums transition-colors",
                picked > 0
                  ? "bg-primary text-primary-foreground"
                  : full
                    ? "bg-muted text-muted-foreground"
                    : "bg-secondary text-secondary-foreground"
              )}
            >
              {picked > 0 && slotsPerMonth === 1 ? (
                <CheckIcon className="size-5" />
              ) : (
                m.month
              )}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1 text-start">
              <span
                className={cn("font-semibold", full && "text-muted-foreground")}
              >
                {label}
              </span>
              <span className="flex items-center gap-2">
                <SlotDots
                  total={slotsPerMonth}
                  taken={m.taken}
                  picked={picked}
                />
                {status && (
                  <span className="text-xs text-muted-foreground">
                    {status}
                  </span>
                )}
              </span>
            </span>
          </>
        )

        const rowClass = cn(
          "flex min-h-16 w-full items-center gap-3 rounded-2xl border bg-card px-3 py-2.5 transition-colors",
          picked > 0 && "border-primary bg-primary/5 ring-2 ring-primary/20",
          full && "border-dashed bg-muted/40"
        )

        if (full) {
          return (
            <li key={m.month} className={rowClass} aria-disabled>
              {body}
              <Badge variant="secondary" className="h-6 px-2.5">
                {t("public.slots.full")}
              </Badge>
            </li>
          )
        }

        if (slotsPerMonth === 1) {
          return (
            <li key={m.month}>
              <button
                type="button"
                aria-pressed={picked > 0}
                disabled={disabled || (picked === 0 && remaining <= 0)}
                onClick={() => set(m.month, picked > 0 ? 0 : 1)}
                className={cn(
                  rowClass,
                  "outline-none hover:border-primary/50 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
                )}
              >
                {body}
                <span
                  className={cn(
                    "rounded-full px-3 py-1.5 text-sm font-medium",
                    picked > 0
                      ? "text-primary"
                      : "bg-secondary text-secondary-foreground"
                  )}
                >
                  {picked > 0
                    ? t("public.slots.picked")
                    : t("public.slots.pick")}
                </span>
              </button>
            </li>
          )
        }

        return (
          <li key={m.month} className={rowClass}>
            {body}
            <Stepper
              value={picked}
              max={canAdd ? picked + 1 : picked}
              disabled={disabled}
              onChange={(count) => set(m.month, count)}
              decreaseLabel={t("public.slots.decrease", { month: label })}
              increaseLabel={t("public.slots.increase", { month: label })}
            />
          </li>
        )
      })}
    </ul>
  )
}

/** One dot per slot: taken (filled grey), yours (primary), free (hollow). */
function SlotDots({
  total,
  taken,
  picked,
}: {
  total: number
  taken: number
  picked: number
}) {
  if (total > 12) return null
  return (
    <span className="flex items-center gap-1" aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={cn(
            "size-2 rounded-full",
            i < taken
              ? "bg-muted-foreground/45"
              : i < taken + picked
                ? "bg-primary"
                : "border border-muted-foreground/50"
          )}
        />
      ))}
    </span>
  )
}

import { cn } from "cn"

import type { MemberStanding } from "@/lib/circle-overview"
import { ARC_RADIUS, ARC_WIDTH, arcPath, ringArcs } from "@/lib/ring"

export const STANDING_STROKE: Record<MemberStanding, string> = {
  late: "stroke-destructive",
  due: "stroke-unpaid",
  review: "stroke-primary",
  turn: "stroke-amber-400",
  paid: "stroke-success",
  upcoming: "stroke-muted-foreground/40",
}

/** Same colors as STANDING_STROKE, for dots. */
export const STANDING_DOT: Record<MemberStanding, string> = {
  late: "bg-destructive",
  due: "bg-unpaid",
  review: "bg-primary",
  turn: "bg-amber-400",
  paid: "bg-success",
  upcoming: "bg-muted-foreground/40",
}

export const STANDING_TEXT: Record<MemberStanding, string> = {
  late: "text-destructive",
  due: "text-orange-800 dark:text-unpaid",
  review: "text-primary",
  turn: "text-amber-700 dark:text-amber-400",
  paid: "text-emerald-800 dark:text-success",
  upcoming: "text-muted-foreground",
}

/** Two half circles: one arc cannot end where it starts. */
const FULL_RING = `${arcPath(0, Math.PI)}${arcPath(Math.PI, 2 * Math.PI)}`

export interface RingGroup<TId extends string> {
  id: TId
  weight: number
  /** Stroke color class. */
  className: string
}

/**
 * One rounded arc per group. Tapping an arc selects it, tapping it again goes
 * back. Pointer-only: the lists below open the same groups by keyboard.
 */
export function StatusRing<TId extends string>({
  groups,
  selected,
  onSelect,
  children,
}: {
  groups: Array<RingGroup<TId>>
  selected: TId | null
  onSelect: (id: TId | null) => void
  /** Shown in the middle. */
  children: React.ReactNode
}) {
  const shown = groups.filter((g) => g.weight > 0)
  const arcs = ringArcs(shown.map((g) => g.weight))
  return (
    <div className="relative mx-auto w-full max-w-78">
      <svg
        viewBox="0 0 200 200"
        fill="none"
        strokeLinecap="round"
        aria-hidden
        className="block w-full"
      >
        {shown.length === 0 && (
          <circle
            cx="100"
            cy="100"
            r={ARC_RADIUS}
            strokeWidth={ARC_WIDTH}
            className="stroke-muted"
          />
        )}
        {shown.map((g, i) => {
          const active = selected === g.id
          const draw = (props: React.SVGProps<SVGPathElement>) =>
            shown.length === 1 ? (
              <path d={FULL_RING} {...props} />
            ) : (
              <path d={arcPath(arcs[i].from, arcs[i].to)} {...props} />
            )
          return (
            <g
              key={g.id}
              data-group={g.id}
              className="cursor-pointer"
              onClick={() => onSelect(active ? null : g.id)}
            >
              {draw({
                strokeWidth: active ? ARC_WIDTH + 5 : ARC_WIDTH,
                className: cn(
                  "transition-[opacity,stroke-width] motion-reduce:transition-none",
                  g.className,
                  selected !== null && !active && "opacity-35"
                ),
              })}
              {/* Wider than it looks, so a thumb hits it. */}
              {draw({ strokeWidth: 30, stroke: "transparent" })}
            </g>
          )
        })}
      </svg>
      <div
        aria-live="polite"
        className="pointer-events-none absolute inset-[17%] flex flex-col items-center justify-center text-center"
      >
        {children}
      </div>
    </div>
  )
}

/** Label, big number and a colored line for the middle of the ring. */
export function RingCenter({
  label,
  value,
  note,
  noteClassName = "text-muted-foreground",
}: {
  label: string
  value: string
  note?: string
  noteClassName?: string
}) {
  return (
    <>
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-[2.3rem] leading-tight font-bold tabular-nums">
        <bdi>{value}</bdi>
      </span>
      {note && (
        <span className={cn("text-sm font-medium", noteClassName)}>{note}</span>
      )}
    </>
  )
}

import { cn } from "cn"

const RING = [
  [44.02, 19.98],
  [49, 32],
  [44.02, 44.02],
  [32, 49],
  [19.98, 44.02],
  [15, 32],
  [19.98, 19.98],
] as const

/** App mark: a ring of monthly turns with the current one highlighted (same as public/logo.svg). */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden
      className={cn("size-8 shrink-0", className)}
    >
      <rect width="64" height="64" rx="16" className="fill-primary" />
      <circle cx="32" cy="15" r="6" fill="#fbbf24" />
      {RING.map(([cx, cy], i) => (
        <circle
          key={i}
          cx={cx}
          cy={cy}
          r="3.6"
          className="fill-primary-foreground"
          fillOpacity={0.52 + 0.07 * i}
        />
      ))}
      <circle
        cx="32"
        cy="32"
        r="6.5"
        fill="none"
        className="stroke-primary-foreground"
        strokeOpacity="0.9"
        strokeWidth="2.5"
      />
    </svg>
  )
}

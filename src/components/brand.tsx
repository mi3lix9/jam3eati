import { cn } from "cn"

/** Eight shares around the pot, clockwise from the top (this month's turn). */
const SHARES = [
  "M25.2 11.08A22 22 0 0 1 38.8 11.08L36.79 17.26A15.5 15.5 0 0 0 27.21 17.26Z",
  "M41.99 12.4A22 22 0 0 1 51.6 22.01L45.81 24.96A15.5 15.5 0 0 0 39.04 18.19Z",
  "M52.92 25.2A22 22 0 0 1 52.92 38.8L46.74 36.79A15.5 15.5 0 0 0 46.74 27.21Z",
  "M51.6 41.99A22 22 0 0 1 41.99 51.6L39.04 45.81A15.5 15.5 0 0 0 45.81 39.04Z",
  "M38.8 52.92A22 22 0 0 1 25.2 52.92L27.21 46.74A15.5 15.5 0 0 0 36.79 46.74Z",
  "M22.01 51.6A22 22 0 0 1 12.4 41.99L18.19 39.04A15.5 15.5 0 0 0 24.96 45.81Z",
  "M11.08 38.8A22 22 0 0 1 11.08 25.2L17.26 27.21A15.5 15.5 0 0 0 17.26 36.79Z",
  "M12.4 22.01A22 22 0 0 1 22.01 12.4L24.96 18.19A15.5 15.5 0 0 0 18.19 24.96Z",
] as const

/**
 * App mark: the members' shares around the shared pot (gold coin), with this
 * month's payout share in gold. Same design as public/logo.svg.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden
      className={cn("size-8 shrink-0", className)}
    >
      <rect width="64" height="64" rx="14" className="fill-primary" />
      {SHARES.map((d, i) => (
        <path
          key={d}
          d={d}
          strokeWidth="1.25"
          strokeLinejoin="round"
          className={
            i === 0
              ? "fill-amber-400 stroke-amber-400"
              : "fill-primary-foreground stroke-primary-foreground"
          }
        />
      ))}
      <circle cx="32" cy="32" r="9" className="fill-amber-400" />
      <circle
        cx="32"
        cy="32"
        r="6.5"
        fill="none"
        strokeWidth="1"
        className="stroke-amber-800/30"
      />
    </svg>
  )
}

import { cn } from "cn"

export interface ColorKeyItem {
  id: string
  /** Background class of the swatch: the exact color it explains. */
  swatch: string
  label: string
  value?: string
}

/** What each color on screen means. Pass only the colors currently shown. */
export function ColorKey({
  label,
  items,
}: {
  label: string
  items: ColorKeyItem[]
}) {
  if (items.length === 0) return null
  return (
    <ul
      aria-label={label}
      className="divide-y overflow-hidden rounded-2xl border bg-card text-sm"
    >
      {items.map((item) => (
        <li
          key={item.id}
          className="flex min-h-10 items-center gap-2.5 px-3.5 py-2"
        >
          <span
            aria-hidden
            className={cn(
              "size-3.5 shrink-0 rounded-[0.3rem] ring-1 ring-foreground/25",
              item.swatch
            )}
          />
          <span className="min-w-0 flex-1">{item.label}</span>
          {item.value && (
            <span className="shrink-0 font-semibold tabular-nums">
              {item.value}
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

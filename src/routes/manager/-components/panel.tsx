import { ChevronDownIcon } from "lucide-react"
import { cn } from "cn"

/** One card of the circle page: a title, then rows. */
export function Panel({ children }: { children: React.ReactNode }) {
  return (
    <section className="divide-y overflow-hidden rounded-2xl border bg-card">
      {children}
    </section>
  )
}

export function PanelHeader({
  title,
  note,
  dot,
}: {
  title: string
  note?: string
  /** Background class of the ring color this card explains. */
  dot?: string
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col">
        <h2 className="font-semibold">{title}</h2>
        {note && (
          <p className="text-sm text-muted-foreground tabular-nums">{note}</p>
        )}
      </div>
      {dot && <span aria-hidden className={cn("size-3.5 rounded-full", dot)} />}
    </div>
  )
}

/** A row that opens its content in place, so nothing needs its own page. */
export function Fold({
  label,
  value,
  dot,
  strong,
  open,
  onToggle,
  children,
}: {
  label: string
  value?: string
  dot?: string
  /** Title weight, for a card that is one fold. */
  strong?: boolean
  open: boolean
  onToggle: () => void
  children: React.ReactNode
}) {
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex min-h-13 w-full items-center gap-3 px-4 py-2 text-start transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        {dot && (
          <span
            aria-hidden
            className={cn("size-3.5 shrink-0 rounded-full", dot)}
          />
        )}
        <span
          className={cn(
            "min-w-0 flex-1",
            strong ? "font-semibold" : "font-medium"
          )}
        >
          {label}
        </span>
        {value && (
          <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
            {value}
          </span>
        )}
        <ChevronDownIcon
          className={cn(
            "size-5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none",
            open && "rotate-180"
          )}
        />
      </button>
      {open && children}
    </>
  )
}

/** A person with a line under the name and one action at the end. */
export function PersonRow({
  name,
  note,
  noteClassName = "text-muted-foreground",
  onOpen,
  children,
}: {
  name: string
  note?: React.ReactNode
  noteClassName?: string
  /** Opens the person's details; plain text without it. */
  onOpen?: () => void
  children?: React.ReactNode
}) {
  const text = (
    <>
      <span className="max-w-full font-semibold break-words">
        <bdi>{name}</bdi>
      </span>
      {note && (
        <span className={cn("text-sm tabular-nums", noteClassName)}>
          {note}
        </span>
      )}
    </>
  )
  const box = "flex min-w-0 flex-1 flex-col justify-center py-2 ps-4 text-start"
  return (
    <div className="flex min-h-15 items-center gap-2 pe-3">
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          className={cn(
            box,
            "self-stretch outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
          )}
        >
          {text}
        </button>
      ) : (
        <div className={box}>{text}</div>
      )}
      {children}
    </div>
  )
}

const TONE = {
  ok: "bg-success/15 text-emerald-800 dark:text-success",
  due: "bg-unpaid/15 text-orange-800 dark:text-unpaid",
  late: "bg-destructive/10 text-destructive",
  gold: "bg-amber-400/20 text-amber-800 dark:text-amber-400",
  info: "bg-primary/10 text-primary",
  muted: "bg-muted text-muted-foreground",
}
export type Tone = keyof typeof TONE

export function Pill({
  tone,
  children,
}: {
  tone: Tone
  children: React.ReactNode
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-xs font-medium whitespace-nowrap",
        TONE[tone]
      )}
    >
      {children}
    </span>
  )
}

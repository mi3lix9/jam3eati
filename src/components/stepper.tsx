import { MinusIcon, PlusIcon } from "lucide-react"
import { cn } from "cn"

import { Button } from "@/components/ui/button"

/** − value + control with 44px tap targets. */
export function Stepper({
  value,
  onChange,
  min = 0,
  max,
  disabled,
  decreaseLabel,
  increaseLabel,
  className,
  children,
}: {
  value: number
  onChange: (next: number) => void
  min?: number
  max: number
  disabled?: boolean
  decreaseLabel: string
  increaseLabel: string
  className?: string
  /** Rendered between the buttons; defaults to the value. */
  children?: React.ReactNode
}) {
  return (
    <div className={cn("flex items-center gap-1", className)}>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-11 rounded-full"
        aria-label={decreaseLabel}
        disabled={disabled || value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        <MinusIcon />
      </Button>
      <output
        aria-live="polite"
        className="min-w-9 text-center text-lg font-semibold tabular-nums"
      >
        {children ?? value}
      </output>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-11 rounded-full"
        aria-label={increaseLabel}
        disabled={disabled || value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        <PlusIcon />
      </Button>
    </div>
  )
}

/** Keeps digits only, Arabic-Indic ones converted to Latin ("١٢" → "12"). */
export function digitsOnly(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, "")
}

/** Editable integer with − / + buttons on either side. `value` stays a string while typing. */
export function NumberField({
  id,
  value,
  onChange,
  min,
  max,
  decreaseLabel,
  increaseLabel,
  invalid,
  placeholder,
}: {
  id: string
  value: string
  onChange: (next: string) => void
  min: number
  max: number
  decreaseLabel: string
  increaseLabel: string
  invalid?: boolean
  placeholder?: string
}) {
  const n = Number(value)
  const step = (delta: number) => {
    const base =
      Number.isFinite(n) && value !== "" ? n : delta > 0 ? min - 1 : min
    onChange(String(Math.min(max, Math.max(min, Math.trunc(base) + delta))))
  }
  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-12 shrink-0 rounded-xl"
        aria-label={decreaseLabel}
        disabled={value !== "" && n <= min}
        onClick={() => step(-1)}
      >
        <MinusIcon />
      </Button>
      <input
        id={id}
        inputMode="numeric"
        dir="ltr"
        autoComplete="off"
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        value={value}
        onChange={(e) => onChange(digitsOnly(e.currentTarget.value))}
        className="h-12 w-full min-w-0 rounded-xl border border-input bg-transparent px-3 text-center text-lg font-semibold tabular-nums outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30"
      />
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-12 shrink-0 rounded-xl"
        aria-label={increaseLabel}
        disabled={value !== "" && n >= max}
        onClick={() => step(1)}
      >
        <PlusIcon />
      </Button>
    </div>
  )
}

import { useState } from "react"
import { cn } from "cn"
import { FileTextIcon } from "lucide-react"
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import type { CircleStatus } from "@/db/schema"
import { useT } from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import type { MonthState } from "@/server/domain"

const CIRCLE_STATUS_CLASS: Record<CircleStatus, string> = {
  draft: "bg-secondary text-secondary-foreground",
  active: "bg-primary text-primary-foreground",
  completed: "bg-muted text-muted-foreground",
}

export function CircleStatusBadge({ status }: { status: CircleStatus }) {
  const t = useT()
  return (
    <Badge className={cn("h-6 shrink-0 px-2.5", CIRCLE_STATUS_CLASS[status])}>
      {t(`manager.status.${status}`)}
    </Badge>
  )
}

/** Capacity meter: approved slots (solid), pending (amber), free (track). */
export function SlotFillBar({
  approved,
  pending,
  capacity,
  className,
}: {
  approved: number
  pending: number
  capacity: number
  className?: string
}) {
  const pct = (n: number) =>
    `${capacity > 0 ? Math.min(100, (n / capacity) * 100) : 0}%`
  return (
    <div
      className={cn(
        "flex h-2 overflow-hidden rounded-full bg-muted",
        className
      )}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={capacity}
      aria-valuenow={approved + pending}
    >
      <div
        className="h-full bg-primary transition-all"
        style={{ width: pct(approved) }}
      />
      <div
        className="h-full bg-warning transition-all"
        style={{ width: pct(pending) }}
      />
    </div>
  )
}

const MONTH_STATE_CLASS: Record<MonthState, string> = {
  paid: "bg-success/15 text-emerald-800 dark:text-success",
  deducted: "bg-primary/10 text-primary",
  due: "bg-unpaid/15 text-orange-800 dark:text-unpaid",
  overdue: "bg-destructive/15 text-destructive",
  upcoming: "bg-muted text-muted-foreground",
}

export function MonthStateBadge({
  state,
  className,
}: {
  state: MonthState
  className?: string
}) {
  const t = useT()
  return (
    <Badge
      variant="secondary"
      className={cn(MONTH_STATE_CLASS[state], className)}
    >
      {t(state === "deducted" ? "manager.turn.noPay" : `month.${state}`)}
    </Badge>
  )
}

export { useFormatDate, useFormatShortMonth } from "@/i18n"

/** Uploaded receipt/proof: images inline (tap to enlarge), PDFs as a link. */
export function UploadPreview({
  path,
  label,
}: {
  path: string
  label: string
}) {
  const url = `/api/files/${path}`
  if (path.toLowerCase().endsWith(".pdf")) {
    return (
      <Button variant="outline" size="sm" asChild>
        <a href={url} target="_blank" rel="noreferrer">
          <FileTextIcon />
          {label}
        </a>
      </Button>
    )
  }
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="block size-24 shrink-0 overflow-hidden rounded-lg border bg-muted"
        >
          <img
            src={url}
            alt={label}
            className="size-full object-cover"
            loading="lazy"
          />
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogTitle>{label}</DialogTitle>
        <img
          src={url}
          alt={label}
          className="max-h-[75svh] w-full rounded-lg object-contain"
        />
      </DialogContent>
    </Dialog>
  )
}

/** Trigger + confirmation dialog; shows errors as toasts. */
export function ConfirmAction({
  trigger,
  title,
  description,
  confirmLabel,
  destructive,
  onConfirm,
}: {
  trigger: React.ReactNode
  title: string
  description?: string
  confirmLabel: string
  destructive?: boolean
  onConfirm: () => Promise<void>
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && (
            <AlertDialogDescription>{description}</AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant={destructive ? "destructive" : "default"}
            disabled={pending}
            onClick={async (event) => {
              event.preventDefault()
              setPending(true)
              try {
                await onConfirm()
                setOpen(false)
              } catch (err) {
                toast.error(errorMessage(t, err))
              } finally {
                setPending(false)
              }
            }}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

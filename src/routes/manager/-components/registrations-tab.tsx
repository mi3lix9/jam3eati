import { useState } from "react"
import { useRouter } from "@tanstack/react-router"
import { CheckIcon, InboxIcon, PhoneIcon, XIcon } from "lucide-react"
import { cn } from "cn"
import { toast } from "sonner"

import { MembershipStatusBadge } from "@/components/membership-status"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import type { MembershipStatus } from "@/db/schema"
import {
  useCount,
  useFormatDate,
  useFormatMoney,
  useFormatMonth,
  useT,
} from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import type { CircleDetail, Registration } from "@/server/manager/circles"
import { approveMembership, rejectMembership } from "@/server/manager/circles"

import { AddMemberDialog } from "./add-member-dialog"

const FILTERS: MembershipStatus[] = ["pending", "approved", "rejected"]

/** "0551234567" → "966551234567" for wa.me links; null if not a Saudi mobile. */
function waNumber(phone: string | null): string | null {
  if (!phone || !/^05\d{8}$/.test(phone)) return null
  return `966${phone.slice(1)}`
}

export function RegistrationsTab({
  detail,
  registrations,
}: {
  detail: CircleDetail
  registrations: Registration[]
}) {
  const t = useT()
  const counts = Object.fromEntries(
    FILTERS.map((s) => [s, registrations.filter((r) => r.status === s).length])
  ) as Record<MembershipStatus, number>
  const [filter, setFilter] = useState<MembershipStatus>(
    counts.pending > 0 || counts.approved === 0 ? "pending" : "approved"
  )
  const [rejecting, setRejecting] = useState<Registration | null>(null)
  const shown = registrations.filter((r) => r.status === filter)
  const draft = detail.circle.status === "draft"

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <div
          role="tablist"
          aria-label={t("manager.registrations.filter")}
          className="-mx-1 flex flex-1 gap-2 overflow-x-auto px-1 pb-1"
        >
          {FILTERS.map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={filter === s}
              onClick={() => setFilter(s)}
              className={cn(
                "inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors",
                filter === s
                  ? "border-foreground bg-foreground text-background"
                  : "bg-card hover:bg-muted"
              )}
            >
              {t(`manager.registrations.filter.${s}`)}
              <span
                className={cn(
                  "min-w-5 rounded-full px-1.5 text-xs tabular-nums",
                  filter === s
                    ? "bg-background/20"
                    : s === "pending" && counts.pending > 0
                      ? "bg-warning text-amber-950"
                      : "bg-muted"
                )}
              >
                {counts[s]}
              </span>
            </button>
          ))}
        </div>
        {draft && <AddMemberDialog detail={detail} />}
      </div>

      {shown.length === 0 ? (
        <Empty className="rounded-2xl border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <InboxIcon />
            </EmptyMedia>
            <EmptyTitle>
              {t(`manager.registrations.empty.${filter}`)}
            </EmptyTitle>
            {filter === "pending" && draft && (
              <EmptyDescription>
                {t("manager.registrations.emptyHint")}
              </EmptyDescription>
            )}
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {shown.map((r) => (
            <RegistrationCard
              key={r.membershipId}
              registration={r}
              detail={detail}
              onReject={() => setRejecting(r)}
            />
          ))}
        </ul>
      )}

      <RejectDialog
        registration={rejecting}
        onClose={() => setRejecting(null)}
      />
    </div>
  )
}

function RegistrationCard({
  registration: r,
  detail,
  onReject,
}: {
  registration: Registration
  detail: CircleDetail
  onReject: () => void
}) {
  const t = useT()
  const router = useRouter()
  const count = useCount()
  const formatMoney = useFormatMoney()
  const formatDate = useFormatDate()
  const formatMonth = useFormatMonth()
  const [approving, setApproving] = useState(false)
  const draft = detail.circle.status === "draft"
  const payout = detail.circle.baseAmount * detail.circle.durationMonths
  const wa = waNumber(r.phone)

  // Same month twice → one chip "Oct 26 ×2".
  const months: Array<{ key: string; label: string; times: number }> = []
  for (const s of r.slots) {
    const key = s.calendarMonth ?? "none"
    const found = months.find((m) => m.key === key)
    if (found) found.times++
    else {
      months.push({
        key,
        label: s.calendarMonth
          ? formatMonth(s.calendarMonth)
          : t("member.payout.unassigned"),
        times: 1,
      })
    }
  }

  async function approve() {
    setApproving(true)
    try {
      await approveMembership({ data: { membershipId: r.membershipId } })
      toast.success(t("manager.registrations.approved", { name: r.name }))
      await router.invalidate()
    } catch (error) {
      toast.error(errorMessage(t, error))
    } finally {
      setApproving(false)
    }
  }

  return (
    <li
      className={cn(
        "flex flex-col gap-3 rounded-2xl border bg-card p-4",
        r.status === "pending" && "border-warning/50"
      )}
    >
      <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary text-lg font-semibold text-secondary-foreground">
          {r.name.trim().charAt(0)}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate font-bold">{r.name}</span>
          <span className="text-xs text-muted-foreground">
            {t("manager.registrations.registeredOn", {
              date: formatDate(r.createdAt),
            })}
          </span>
        </div>
        <MembershipStatusBadge status={r.status} />
      </div>

      {r.phone && (
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="h-10 flex-1 justify-start gap-2 rounded-xl"
            asChild
          >
            <a href={`tel:${r.phone}`}>
              <PhoneIcon />
              <span dir="ltr" className="tabular-nums">
                {r.phone}
              </span>
            </a>
          </Button>
          {wa && (
            <Button variant="outline" className="h-10 rounded-xl" asChild>
              <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">
                {t("manager.registrations.whatsapp")}
              </a>
            </Button>
          )}
        </div>
      )}

      {r.slots.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-muted-foreground">
            {t("manager.registrations.slots", {
              slots: count("slot", r.slotCount),
            })}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {months.map((m) => (
              <span
                key={m.key}
                className="inline-flex h-7 items-center gap-1 rounded-lg bg-muted px-2.5 text-sm font-medium"
              >
                {m.label}
                {m.times > 1 && (
                  <span className="font-bold text-primary tabular-nums">
                    ×{m.times}
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>
      )}

      {r.slotCount > 0 && (
        <dl className="grid grid-cols-2 gap-2 rounded-xl bg-muted/50 p-3 text-sm">
          <div className="flex flex-col">
            <dt className="text-xs text-muted-foreground">
              {t("manager.members.monthlyDue")}
            </dt>
            <dd className="font-bold tabular-nums">
              {formatMoney(r.monthlyDue)}
            </dd>
          </div>
          <div className="flex flex-col">
            <dt className="text-xs text-muted-foreground">
              {t("manager.registrations.payout")}
            </dt>
            <dd className="font-bold tabular-nums">
              {formatMoney(r.slotCount * payout)}
            </dd>
          </div>
        </dl>
      )}

      {r.status === "rejected" && r.reviewNote && (
        <p className="rounded-xl bg-destructive/5 px-3 py-2 text-sm">
          <span className="block text-xs text-muted-foreground">
            {t("member.status.reviewNote")}
          </span>
          {r.reviewNote}
        </p>
      )}

      {draft && r.status === "pending" && (
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Button
            className="h-11 rounded-xl text-base"
            disabled={approving}
            onClick={approve}
          >
            {approving ? <Spinner /> : <CheckIcon />}
            {t("manager.registrations.approve")}
          </Button>
          <Button
            variant="outline"
            className="h-11 rounded-xl px-4 text-destructive hover:text-destructive"
            disabled={approving}
            onClick={onReject}
          >
            <XIcon />
            {t("manager.registrations.reject")}
          </Button>
        </div>
      )}
      {draft && r.status === "approved" && (
        <Button
          variant="ghost"
          className="h-10 self-start text-destructive hover:text-destructive"
          onClick={onReject}
        >
          <XIcon />
          {t("manager.registrations.cancelMembership")}
        </Button>
      )}
    </li>
  )
}

function RejectDialog({
  registration,
  onClose,
}: {
  registration: Registration | null
  onClose: () => void
}) {
  const t = useT()
  const router = useRouter()
  const [note, setNote] = useState("")
  const [pending, setPending] = useState(false)

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!registration) return
    setPending(true)
    try {
      await rejectMembership({
        data: {
          membershipId: registration.membershipId,
          note: note.trim() || undefined,
        },
      })
      toast.success(
        t("manager.registrations.rejected", { name: registration.name })
      )
      setNote("")
      onClose()
      await router.invalidate()
    } catch (error) {
      toast.error(errorMessage(t, error))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog
      open={registration !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {registration?.status === "approved"
                ? t("manager.registrations.cancelTitle", {
                    name: registration.name,
                  })
                : t("manager.registrations.rejectTitle", {
                    name: registration?.name ?? "",
                  })}
            </DialogTitle>
            <DialogDescription>
              {t("manager.registrations.rejectDescription")}
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="reject-note">
              {t("manager.registrations.rejectNote")}
            </FieldLabel>
            <Textarea
              id="reject-note"
              maxLength={500}
              rows={3}
              className="rounded-xl"
              value={note}
              onChange={(e) => setNote(e.currentTarget.value)}
            />
            <FieldDescription>
              {t("manager.registrations.rejectNoteHint")}
            </FieldDescription>
          </Field>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={onClose}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              variant="destructive"
              className="h-11"
              disabled={pending}
            >
              {pending && <Spinner />}
              {t("manager.registrations.rejectConfirm")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

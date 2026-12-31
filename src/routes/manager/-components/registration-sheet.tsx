import { useState } from "react"
import { useRouter } from "@tanstack/react-router"
import { CheckIcon } from "lucide-react"
import { toast } from "sonner"

import { BottomSheet } from "@/components/bottom-sheet"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import {
  useCount,
  useFormatDate,
  useFormatMoney,
  useFormatMonth,
  useLocale,
  useT,
} from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import type { CircleDetail, Registration } from "@/server/manager/circles"
import { approveMembership, rejectMembership } from "@/server/manager/circles"

import { ContactButtons } from "./contact-buttons"

/** One registration in a draft circle: details, accept, reject or cancel. */
export function RegistrationSheet({
  registration: r,
  detail,
  onClose,
}: {
  registration: Registration | null
  detail: CircleDetail
  onClose: () => void
}) {
  const t = useT()
  const formatDate = useFormatDate()
  return (
    <BottomSheet
      open={r !== null}
      onClose={onClose}
      title={r && <bdi>{r.name}</bdi>}
      description={
        r &&
        t("manager.registrations.registeredOn", {
          date: formatDate(r.createdAt),
        })
      }
    >
      {r && (
        <Details
          key={r.membershipId}
          registration={r}
          detail={detail}
          onDone={onClose}
        />
      )}
    </BottomSheet>
  )
}

function Details({
  registration: r,
  detail,
  onDone,
}: {
  registration: Registration
  detail: CircleDetail
  onDone: () => void
}) {
  const t = useT()
  const count = useCount()
  const router = useRouter()
  const formatMoney = useFormatMoney()
  const formatMonth = useFormatMonth()
  const separator = useLocale() === "ar" ? "، " : ", "
  const [rejecting, setRejecting] = useState(false)
  const [note, setNote] = useState("")
  const [pending, setPending] = useState(false)
  const months = r.slots.map((s) =>
    s.calendarMonth
      ? formatMonth(s.calendarMonth)
      : t("member.payout.unassigned")
  )

  async function decide(action: () => Promise<unknown>, done: string) {
    setPending(true)
    try {
      await action()
      toast.success(done)
      onDone()
      await router.invalidate()
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ContactButtons phone={r.phone} />
      {r.slotCount > 0 && (
        <dl className="divide-y">
          {[
            [t("manager.members.shareCount"), count("slot", r.slotCount)],
            [t("manager.registrations.months"), months.join(separator)],
            [t("manager.members.monthlyDue"), formatMoney(r.monthlyDue)],
            [
              t("manager.registrations.payout"),
              formatMoney(r.slotCount * detail.calculator.payoutPerSlot),
            ],
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-muted-foreground">{label}</dt>
              <dd className="text-end font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {r.status === "rejected" && r.reviewNote && (
        <p className="rounded-xl bg-muted px-3 py-2">
          <span className="block text-xs text-muted-foreground">
            {t("member.status.reviewNote")}
          </span>
          {r.reviewNote}
        </p>
      )}
      {r.status !== "rejected" &&
        (rejecting ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              void decide(
                () =>
                  rejectMembership({
                    data: {
                      membershipId: r.membershipId,
                      note: note.trim() || undefined,
                    },
                  }),
                t("manager.registrations.rejected", { name: r.name })
              )
            }}
          >
            <p className="text-muted-foreground">
              {t("manager.registrations.rejectDescription")}
            </p>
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
                onChange={(event) => setNote(event.currentTarget.value)}
              />
              <FieldDescription>
                {t("manager.registrations.rejectNoteHint")}
              </FieldDescription>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="submit"
                variant="destructive"
                className="h-12 rounded-xl"
                disabled={pending}
              >
                {pending && <Spinner />}
                {t(
                  r.status === "approved"
                    ? "manager.registrations.cancelMembership"
                    : "manager.registrations.rejectConfirm"
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-12 rounded-xl"
                onClick={() => setRejecting(false)}
              >
                {t("common.back")}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-1">
            {r.status === "pending" && (
              <Button
                className="h-12 rounded-xl text-base"
                disabled={pending}
                onClick={() =>
                  decide(
                    () =>
                      approveMembership({
                        data: { membershipId: r.membershipId },
                      }),
                    t("manager.registrations.approved", { name: r.name })
                  )
                }
              >
                {pending ? <Spinner /> : <CheckIcon />}
                {t("manager.registrations.approve")}
              </Button>
            )}
            <Button
              variant="ghost"
              className="h-12 rounded-xl text-destructive hover:text-destructive"
              disabled={pending}
              onClick={() => setRejecting(true)}
            >
              {t(
                r.status === "approved"
                  ? "manager.registrations.cancelMembership"
                  : "manager.registrations.reject"
              )}
            </Button>
          </div>
        ))}
    </div>
  )
}

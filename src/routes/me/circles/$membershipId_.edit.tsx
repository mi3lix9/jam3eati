import { useEffect, useState } from "react"
import { Link, createFileRoute, useRouter } from "@tanstack/react-router"
import type { ErrorComponentProps } from "@tanstack/react-router"
import { ArrowLeftIcon, ArrowRightIcon, LogOutIcon } from "lucide-react"
import { toast } from "sonner"

import {
  SlotPicker,
  clampSelection,
  selectedCount,
  selectedMonths,
} from "@/components/slot-picker"
import type { Selection } from "@/components/slot-picker"
import { Alert, AlertDescription } from "@/components/ui/alert"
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
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { useCount, useFormatMoney, useLocale, useT } from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import type { MySlots } from "@/server/member/slots"
import {
  getMySlots,
  updateMySlots,
  withdrawMyRegistration,
} from "@/server/member/slots"

export const Route = createFileRoute("/me/circles/$membershipId_/edit")({
  loader: ({ params }) =>
    getMySlots({ data: { membershipId: params.membershipId } }),
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? `${loaderData.circleName} · جمعيتي` : "جمعيتي" },
    ],
  }),
  component: EditSlots,
  pendingComponent: EditSkeleton,
  errorComponent: EditError,
})

function BackLink() {
  const t = useT()
  const locale = useLocale()
  const { membershipId } = Route.useParams()
  const BackIcon = locale === "ar" ? ArrowRightIcon : ArrowLeftIcon
  return (
    <Button variant="ghost" className="-ms-2 h-10 self-start" asChild>
      <Link to="/me/circles/$membershipId" params={{ membershipId }}>
        <BackIcon />
        {t("member.circle.details")}
      </Link>
    </Button>
  )
}

function EditError({ error }: ErrorComponentProps) {
  const t = useT()
  return (
    <div className="flex flex-col gap-4">
      <BackLink />
      <Alert variant="destructive">
        <AlertDescription>{errorMessage(t, error)}</AlertDescription>
      </Alert>
    </div>
  )
}

function EditSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-8 w-32" />
      <Skeleton className="h-16 rounded-2xl" />
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} className="h-16 rounded-2xl" />
      ))}
    </div>
  )
}

function toSelection(months: number[]): Selection {
  const selection: Selection = {}
  for (const m of months) selection[m] = (selection[m] ?? 0) + 1
  return selection
}

function EditSlots() {
  const t = useT()
  const count = useCount()
  const slots = Route.useLoaderData()
  const [selection, setSelection] = useState(() => toSelection(slots.mine))
  // Fresh availability (after a failed save) may no longer fit the pick.
  useEffect(() => {
    setSelection((current) => clampSelection(current, slots.months))
  }, [slots.months])
  const picked = selectedCount(selection)
  const total = picked + slots.unassigned
  const max = slots.maxSlotsPerPerson ?? Infinity
  const rejected = slots.membershipStatus === "rejected"
  const changed = selectedMonths(selection).join() !== slots.mine.join() // both ascending

  return (
    <div className="flex flex-col gap-4">
      <BackLink />
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">
          {t(rejected ? "member.reapply.button" : "member.edit.title")}
        </h1>
        <p className="text-sm text-muted-foreground">{slots.circleName}</p>
      </div>

      {!slots.editable ? (
        <Alert>
          <AlertDescription>{t("member.edit.locked")}</AlertDescription>
        </Alert>
      ) : (
        <>
          <p className="text-sm leading-6 text-muted-foreground">
            {t(
              rejected
                ? "member.reapply.description"
                : "member.edit.description"
            )}
          </p>
          {slots.membershipStatus === "approved" && (
            <p className="rounded-xl bg-warning/12 px-3 py-2 text-sm leading-6 text-amber-950 dark:text-amber-100">
              {t("member.edit.reapprove")}
            </p>
          )}
          {slots.unassigned > 0 && (
            <p className="rounded-xl bg-secondary px-3 py-2 text-sm text-secondary-foreground">
              {t("member.edit.unassigned", {
                slots: count("slot", slots.unassigned),
              })}
            </p>
          )}
          {slots.maxSlotsPerPerson !== null && (
            <p className="rounded-xl bg-secondary px-3 py-2 text-sm text-secondary-foreground">
              {t("public.slots.max", { max: slots.maxSlotsPerPerson })}
            </p>
          )}
          <SlotPicker
            months={slots.months}
            slotsPerMonth={slots.slotsPerMonth}
            selection={selection}
            onChange={setSelection}
            remaining={max - total}
          />
          {!rejected && <WithdrawButton slots={slots} />}
          <SaveBar
            slots={slots}
            selection={selection}
            total={total}
            changed={changed}
          />
        </>
      )}
    </div>
  )
}

/** Sticky above the phone tab bar: what the new pick costs and pays, and Save. */
function SaveBar({
  slots,
  selection,
  total,
  changed,
}: {
  slots: MySlots
  selection: Selection
  total: number
  changed: boolean
}) {
  const t = useT()
  const router = useRouter()
  const count = useCount()
  const formatMoney = useFormatMoney()
  const [pending, setPending] = useState(false)

  async function save() {
    setPending(true)
    try {
      await updateMySlots({
        data: {
          membershipId: slots.membershipId,
          months: selectedMonths(selection),
        },
      })
      toast.success(
        t(
          slots.membershipStatus === "rejected"
            ? "member.reapply.sent"
            : slots.membershipStatus === "approved"
              ? "member.edit.savedReapprove"
              : "member.edit.saved"
        )
      )
      await router.invalidate()
      await router.navigate({
        to: "/me/circles/$membershipId",
        params: { membershipId: slots.membershipId },
      })
    } catch (error) {
      toast.error(errorMessage(t, error))
      await router.invalidate()
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 flex items-center gap-3 rounded-2xl border bg-background/95 p-3 shadow-lg backdrop-blur-md md:bottom-4">
      <div className="flex min-w-0 flex-1 flex-col">
        {total === 0 ? (
          <span className="text-sm leading-5 text-muted-foreground">
            {t("member.edit.pickOne")}
          </span>
        ) : (
          <>
            <span className="text-xs text-muted-foreground">
              {t("public.cta.selected", { slots: count("slot", total) })}
            </span>
            <span className="text-base leading-6 font-bold tabular-nums">
              {formatMoney(total * slots.baseAmount)}
            </span>
            <span className="text-xs text-emerald-700 tabular-nums dark:text-emerald-400">
              {t("public.cta.payout", {
                amount: formatMoney(
                  total * slots.baseAmount * slots.durationMonths
                ),
              })}
            </span>
          </>
        )}
      </div>
      <Button
        className="h-12 shrink-0 rounded-xl px-5 text-base"
        disabled={pending || !changed || total === 0}
        onClick={save}
      >
        {pending && <Spinner />}
        {t(
          slots.membershipStatus === "rejected"
            ? "member.reapply.submit"
            : "member.edit.save"
        )}
      </Button>
    </div>
  )
}

function WithdrawButton({ slots }: { slots: MySlots }) {
  const t = useT()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          className="h-11 self-center text-destructive hover:text-destructive"
        >
          <LogOutIcon />
          {t("member.edit.withdraw")}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("member.edit.withdrawTitle", { name: slots.circleName })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("member.edit.withdrawDescription")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={busy}
            onClick={async (event) => {
              event.preventDefault()
              setBusy(true)
              try {
                await withdrawMyRegistration({
                  data: { membershipId: slots.membershipId },
                })
                toast.success(t("member.edit.withdrawn"))
                await router.navigate({ to: "/me" })
              } catch (error) {
                toast.error(errorMessage(t, error))
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy && <Spinner />}
            {t("member.edit.withdrawConfirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

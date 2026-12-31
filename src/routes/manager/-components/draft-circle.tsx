import { useState } from "react"
import { useRouter } from "@tanstack/react-router"
import { CheckIcon, PlayIcon, UserPlusIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useCount, useFormatMonth, useLocale, useT } from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import type {
  CircleDetail,
  CircleShare,
  Registration,
} from "@/server/manager/circles"
import { activateCircle, approveMembership } from "@/server/manager/circles"

import { AddMemberSheet } from "./add-member-sheet"
import { CircleHeader } from "./circle-header"
import { InfoSheet } from "./info-sheet"
import { Fold, Panel, PanelHeader, PersonRow, Pill } from "./panel"
import { RegistrationSheet } from "./registration-sheet"
import { ShareLinkCard } from "./share-link"
import { ConfirmAction } from "./shared"
import { RingCenter, StatusRing } from "./status-ring"
import { TurnList, TurnSheet } from "./turns"

type SlotGroup = "approved" | "pending" | "free"
type Section = "turns" | "approved" | "rejected"
type Open =
  | { sheet: "info" | "add" }
  | { sheet: "registration"; id: string }
  | { sheet: "turn"; share: CircleShare }

const STROKE: Record<SlotGroup, string> = {
  approved: "stroke-primary",
  pending: "stroke-warning",
  free: "stroke-muted-foreground/25",
}

/** The page of a circle that is still registering: fill it, then activate. */
export function DraftCircle({
  detail,
  registrations,
  origin,
  initial,
}: {
  detail: CircleDetail
  registrations: Registration[]
  origin: string
  initial: { member?: string }
}) {
  const t = useT()
  const count = useCount()
  const formatMonth = useFormatMonth()
  const separator = useLocale() === "ar" ? "، " : ", "
  const { circle, shares } = detail
  const [selected, setSelected] = useState<SlotGroup | null>(null)
  const [folds, setFolds] = useState<Set<Section>>(() => new Set())
  const [open, setOpen] = useState<Open | null>(() =>
    initial.member ? { sheet: "registration", id: initial.member } : null
  )
  const close = () => setOpen(null)
  const toggle = (id: Section) => {
    const next = new Set(folds)
    if (!next.delete(id)) next.add(id)
    setFolds(next)
  }

  const slots: Record<SlotGroup, number> = {
    approved: shares.filter((s) => s.membershipStatus === "approved").length,
    pending: shares.filter((s) => s.membershipStatus === "pending").length,
    free: Math.max(0, circle.capacity - shares.length),
  }
  const byStatus = (status: Registration["status"]) =>
    registrations.filter((r) => r.status === status)
  const pending = byStatus("pending")
  const approved = byStatus("approved")
  const rejected = byStatus("rejected")
  const unassigned = shares.filter((s) => s.payoutMonth === null)
  const monthsOf = (r: Registration) =>
    r.slots
      .flatMap((s) => (s.calendarMonth ? [formatMonth(s.calendarMonth)] : []))
      .join(separator)
  const ready =
    pending.length === 0 &&
    unassigned.length === 0 &&
    detail.availability.every((m) => m.free === 0)
  const blockers = [
    slots.free > 0 &&
      t("manager.slots.blockFree", { slots: count("slot", slots.free) }),
    slots.pending > 0 &&
      t("manager.slots.blockPending", { slots: count("slot", slots.pending) }),
    unassigned.length > 0 && t("manager.slots.blockUnassigned"),
  ].filter(Boolean)

  return (
    <div className="flex flex-col gap-3">
      <CircleHeader
        name={circle.name}
        onInfo={() => setOpen({ sheet: "info" })}
      >
        <Pill tone={circle.registrationOpen ? "ok" : "muted"}>
          {t(
            circle.registrationOpen
              ? "manager.share.open"
              : "manager.share.closed"
          )}
        </Pill>
      </CircleHeader>

      <div className="grid gap-3 md:grid-cols-2 md:items-start">
        <section className="flex flex-col gap-4 rounded-2xl border bg-card p-4 md:sticky md:top-20">
          <p className="text-center font-semibold">
            {t("manager.circles.startsIn", {
              month: formatMonth(circle.startMonth),
            })}
          </p>
          <StatusRing
            groups={(["approved", "pending", "free"] as const).map((id) => ({
              id,
              weight: slots[id],
              className: STROKE[id],
            }))}
            selected={selected}
            onSelect={setSelected}
          >
            {selected ? (
              <RingCenter
                label={t(`manager.slots.${selected}`)}
                value={String(slots[selected])}
                note={t("manager.draft.ofSlots", {
                  slots: count("slot", circle.capacity),
                })}
              />
            ) : (
              <RingCenter
                label={t("manager.detail.filled")}
                value={t("manager.draft.taken", {
                  taken: shares.length,
                  total: circle.capacity,
                })}
                note={
                  slots.free > 0
                    ? t("manager.slots.blockFree", {
                        slots: count("slot", slots.free),
                      })
                    : t("manager.slots.monthFull")
                }
              />
            )}
          </StatusRing>
          {pending.length > 0 ? (
            <ApproveAll registrations={pending} />
          ) : (
            <ActivateButton circleId={circle.id} ready={ready} />
          )}
          {blockers.length > 0 && (
            <p className="text-center text-sm text-muted-foreground">
              {t("manager.draft.before", { list: blockers.join(separator) })}
            </p>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-3">
          {pending.length > 0 && (
            <Panel>
              <PanelHeader
                title={t("manager.draft.requests")}
                note={t("manager.draft.requestsHint")}
                dot="bg-warning"
              />
              {pending.map((r) => (
                <PersonRow
                  key={r.membershipId}
                  name={r.name}
                  note={`${count("slot", r.slotCount)} · ${monthsOf(r)}`}
                  onOpen={() =>
                    setOpen({ sheet: "registration", id: r.membershipId })
                  }
                >
                  <ApproveButton registration={r} />
                </PersonRow>
              ))}
            </Panel>
          )}
          {unassigned.length > 0 && (
            <Panel>
              <PanelHeader
                title={t("manager.schedule.unassigned")}
                note={t("manager.draft.unassignedHint")}
              />
              {unassigned.map((s) => (
                <PersonRow key={s.id} name={s.memberName}>
                  <Button
                    variant="secondary"
                    className="h-11 rounded-xl px-3"
                    onClick={() => setOpen({ sheet: "turn", share: s })}
                  >
                    {t("manager.draft.chooseMonth")}
                  </Button>
                </PersonRow>
              ))}
            </Panel>
          )}
          <ShareLinkCard circle={circle} origin={origin} />
          <Panel>
            <Fold
              strong
              label={t("manager.nav.members")}
              value={count("member", approved.length)}
              open={folds.has("approved")}
              onToggle={() => toggle("approved")}
            >
              <div className="divide-y">
                {approved.map((r) => (
                  <PersonRow
                    key={r.membershipId}
                    name={r.name}
                    note={[count("slot", r.slotCount), monthsOf(r)]
                      .filter(Boolean)
                      .join(" · ")}
                    onOpen={() =>
                      setOpen({ sheet: "registration", id: r.membershipId })
                    }
                  />
                ))}
                <button
                  type="button"
                  onClick={() => setOpen({ sheet: "add" })}
                  className="flex min-h-12 w-full items-center justify-center gap-2 font-semibold text-primary outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
                >
                  <UserPlusIcon className="size-4" />
                  {t("manager.members.add")}
                </button>
              </div>
            </Fold>
            <Fold
              strong
              label={t("manager.turns.list")}
              value={
                slots.free > 0
                  ? t("manager.turns.free", { count: slots.free })
                  : t("manager.slots.monthFull")
              }
              open={folds.has("turns")}
              onToggle={() => toggle("turns")}
            >
              <TurnList
                detail={detail}
                onChange={(share) => setOpen({ sheet: "turn", share })}
              />
            </Fold>
            {rejected.length > 0 && (
              <Fold
                strong
                label={t("manager.draft.rejected")}
                value={String(rejected.length)}
                open={folds.has("rejected")}
                onToggle={() => toggle("rejected")}
              >
                <div className="divide-y">
                  {rejected.map((r) => (
                    <PersonRow
                      key={r.membershipId}
                      name={r.name}
                      note={r.reviewNote}
                      onOpen={() =>
                        setOpen({ sheet: "registration", id: r.membershipId })
                      }
                    />
                  ))}
                </div>
              </Fold>
            )}
          </Panel>
        </div>
      </div>

      <InfoSheet
        detail={detail}
        open={open?.sheet === "info"}
        onClose={close}
      />
      <AddMemberSheet
        detail={detail}
        open={open?.sheet === "add"}
        onClose={close}
      />
      <RegistrationSheet
        registration={
          open?.sheet === "registration"
            ? (registrations.find((r) => r.membershipId === open.id) ?? null)
            : null
        }
        detail={detail}
        onClose={close}
      />
      <TurnSheet
        share={open?.sheet === "turn" ? open.share : null}
        detail={detail}
        onClose={close}
      />
    </div>
  )
}

function ActivateButton({
  circleId,
  ready,
}: {
  circleId: string
  ready: boolean
}) {
  const t = useT()
  const router = useRouter()
  return (
    <ConfirmAction
      trigger={
        <Button className="h-12 w-full rounded-xl text-base" disabled={!ready}>
          <PlayIcon />
          {t("manager.schedule.activate")}
        </Button>
      }
      title={t("manager.schedule.activate")}
      description={t("manager.schedule.activateConfirm")}
      confirmLabel={t("manager.schedule.activate")}
      onConfirm={async () => {
        await activateCircle({ data: { circleId } })
        toast.success(t("manager.schedule.activated"))
        await router.invalidate()
      }}
    />
  )
}

function ApproveButton({ registration: r }: { registration: Registration }) {
  const t = useT()
  const router = useRouter()
  const [pending, setPending] = useState(false)
  return (
    <Button
      className="h-11 rounded-xl px-4"
      disabled={pending}
      onClick={async () => {
        setPending(true)
        try {
          await approveMembership({ data: { membershipId: r.membershipId } })
          toast.success(t("manager.registrations.approved", { name: r.name }))
          await router.invalidate()
        } catch (err) {
          toast.error(errorMessage(t, err))
        } finally {
          setPending(false)
        }
      }}
    >
      {pending && <Spinner />}
      {t("manager.registrations.approve")}
    </Button>
  )
}

function ApproveAll({ registrations }: { registrations: Registration[] }) {
  const t = useT()
  const router = useRouter()
  const separator = useLocale() === "ar" ? "، " : ", "
  return (
    <ConfirmAction
      trigger={
        <Button className="h-12 w-full rounded-xl text-base">
          <CheckIcon />
          {t("manager.draft.approveAll", { count: registrations.length })}
        </Button>
      }
      title={t("manager.draft.approveAllTitle")}
      description={registrations.map((r) => r.name).join(separator)}
      confirmLabel={t("manager.registrations.approve")}
      onConfirm={async () => {
        try {
          for (const r of registrations)
            await approveMembership({ data: { membershipId: r.membershipId } })
          toast.success(t("manager.draft.approvedAll"))
        } finally {
          // Some may be approved even if a later one failed.
          await router.invalidate()
        }
      }}
    />
  )
}

import { useState } from "react"
import { useRouter } from "@tanstack/react-router"
import { BellRingIcon, CheckIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useT } from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import type { CircleMember } from "@/server/manager/circles"
import { remindMembers } from "@/server/manager/reminders"

import { ConfirmAction } from "./shared"

/** Sends one member the reminder; at most one a day. */
export function RemindButton({
  circleId,
  member,
}: {
  circleId: string
  member: CircleMember
}) {
  const t = useT()
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const reminded = member.remindedToday

  async function remind() {
    setPending(true)
    try {
      const [outcome] = await remindMembers({
        data: { circleId, membershipIds: [member.membershipId] },
      })
      const message = t(`manager.remind.${outcome}`)
      if (outcome === "sent") toast.success(message)
      else if (outcome === "failed" || outcome === "unreachable")
        toast.error(message)
      else toast.info(message)
      await router.invalidate()
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setPending(false)
    }
  }

  return (
    <Button
      variant="secondary"
      className="h-11 shrink-0 rounded-xl px-3"
      disabled={reminded || pending}
      onClick={remind}
    >
      {pending ? <Spinner /> : reminded ? <CheckIcon /> : <BellRingIcon />}
      {t(reminded ? "manager.remind.done" : "manager.remind.one")}
    </Button>
  )
}

/** Reminds a whole group (everyone owing, or only the late ones). */
export function RemindGroup({
  circleId,
  members,
  group,
}: {
  circleId: string
  members: CircleMember[]
  group: "all" | "late" | "due"
}) {
  const t = useT()
  const router = useRouter()
  const waiting = members.filter((m) => !m.remindedToday)
  if (waiting.length === 0) {
    return (
      <Button className="h-12 w-full rounded-xl text-base" disabled>
        <CheckIcon />
        {t("manager.remind.allDone")}
      </Button>
    )
  }
  return (
    <ConfirmAction
      trigger={
        <Button className="h-12 w-full rounded-xl text-base">
          <BellRingIcon />
          {waiting.length === 1
            ? t("manager.remind.person", { name: waiting[0].name })
            : t(`manager.remind.${group}`, { count: waiting.length })}
        </Button>
      }
      title={t("manager.remind.confirmTitle")}
      description={t("manager.remind.confirmDescription", {
        count: waiting.length,
      })}
      confirmLabel={t("manager.remind.confirm")}
      onConfirm={async () => {
        const outcomes = await remindMembers({
          data: {
            circleId,
            membershipIds: waiting.map((m) => m.membershipId),
          },
        })
        const sent = outcomes.filter((o) => o === "sent").length
        const missed = outcomes.filter(
          (o) => o === "failed" || o === "unreachable"
        ).length
        if (missed > 0)
          toast.error(t("manager.remind.partial", { sent, missed }))
        else toast.success(t("manager.remind.sentCount", { count: sent }))
        await router.invalidate()
      }}
    />
  )
}

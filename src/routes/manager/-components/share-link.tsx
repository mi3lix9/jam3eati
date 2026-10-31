import { useEffect, useState } from "react"
import { useRouter } from "@tanstack/react-router"
import {
  CheckIcon,
  CopyIcon,
  LinkIcon,
  RefreshCwIcon,
  Share2Icon,
} from "lucide-react"
import { cn } from "cn"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { useCount, useFormatMoney, useT } from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import type { CircleSummary } from "@/server/manager/circles"
import {
  regenerateInviteCode,
  setRegistrationOpen,
} from "@/server/manager/circles"

import { ConfirmAction } from "./shared"

type ShareCircle = Pick<
  CircleSummary,
  | "id"
  | "name"
  | "status"
  | "baseAmount"
  | "durationMonths"
  | "inviteCode"
  | "registrationOpen"
>

export function inviteUrl(origin: string, inviteCode: string): string {
  return `${origin}/j/${inviteCode}`
}

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={cn("size-5 fill-current", className)}
    >
      <path d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.38-1.47-.88-.79-1.47-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.6-.92-2.2-.24-.58-.49-.5-.67-.5h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.48.71.31 1.26.49 1.7.63.71.22 1.36.19 1.87.12.57-.09 1.75-.72 2-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.31l-.34-.2-3.56.93.95-3.47-.22-.36a9.4 9.4 0 0 1-1.44-5.01c0-5.2 4.23-9.43 9.43-9.43a9.37 9.37 0 0 1 6.67 2.77 9.37 9.37 0 0 1 2.76 6.67c0 5.2-4.23 9.42-9.44 9.42m8.03-17.45A11.27 11.27 0 0 0 12.05.73C5.8.73.7 5.82.7 12.08c0 2 .52 3.95 1.52 5.67L.6 23.7l6.09-1.6a11.33 11.33 0 0 0 5.36 1.37h.01c6.25 0 11.34-5.1 11.35-11.36a11.3 11.3 0 0 0-3.33-8.04" />
    </svg>
  )
}

/**
 * The registration link with copy / WhatsApp / native share, the open-closed
 * switch and "new link" (old one stops working, so it asks first).
 */
export function ShareLinkCard({
  circle,
  origin,
  className,
}: {
  circle: ShareCircle
  origin: string
  className?: string
}) {
  const t = useT()
  const router = useRouter()
  const count = useCount()
  const formatMoney = useFormatMoney()
  const [copied, setCopied] = useState(false)
  const [canShare, setCanShare] = useState(false)
  const [toggling, setToggling] = useState(false)
  const url = inviteUrl(origin, circle.inviteCode)
  const draft = circle.status === "draft"
  const open = draft && circle.registrationOpen
  const message = t("manager.share.message", {
    name: circle.name,
    amount: formatMoney(circle.baseAmount),
    months: count("month", circle.durationMonths),
    payout: formatMoney(circle.baseAmount * circle.durationMonths),
    url,
  })

  useEffect(() => {
    setCanShare(typeof navigator.share === "function")
  }, [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      toast.success(t("manager.share.copied"))
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error(t("common.error"))
    }
  }

  async function share() {
    try {
      await navigator.share({ title: circle.name, text: message })
    } catch {
      // Dismissed by the user.
    }
  }

  async function toggle(next: boolean) {
    setToggling(true)
    try {
      await setRegistrationOpen({ data: { circleId: circle.id, open: next } })
      toast.success(
        t(next ? "manager.share.openedToast" : "manager.share.closedToast")
      )
      await router.invalidate()
    } catch (error) {
      toast.error(errorMessage(t, error))
    } finally {
      setToggling(false)
    }
  }

  return (
    <section
      className={cn(
        "flex flex-col gap-4 rounded-2xl border bg-card p-4",
        className
      )}
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
          <LinkIcon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="font-bold">{t("manager.share.title")}</h2>
          <p className="text-sm leading-5 text-muted-foreground">
            {draft
              ? t("manager.share.description")
              : t("manager.share.notDraft")}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-xl border bg-muted/60 p-1.5 ps-3">
        <span
          dir="ltr"
          className="min-w-0 flex-1 truncate text-start font-mono text-sm tabular-nums"
          title={url}
        >
          {url.replace(/^https?:\/\//, "")}
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="size-10 shrink-0"
          aria-label={t("manager.share.copy")}
          onClick={copy}
        >
          {copied ? <CheckIcon className="text-success" /> : <CopyIcon />}
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Button
          className="h-11 bg-[#25D366] text-[#0b3d20] hover:bg-[#25D366]/85"
          asChild
        >
          <a
            href={`https://wa.me/?text=${encodeURIComponent(message)}`}
            target="_blank"
            rel="noreferrer"
          >
            <WhatsAppIcon />
            {t("manager.share.whatsapp")}
          </a>
        </Button>
        {canShare ? (
          <Button variant="outline" className="h-11" onClick={share}>
            <Share2Icon />
            {t("manager.share.share")}
          </Button>
        ) : (
          <Button variant="outline" className="h-11" onClick={copy}>
            <CopyIcon />
            {t("manager.share.copy")}
          </Button>
        )}
      </div>

      {draft && (
        <div className="flex flex-col gap-1 border-t pt-3">
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
            <span className="flex flex-col">
              <span className="font-medium">
                {t("manager.share.registration")}
              </span>
              <span
                className={cn(
                  "text-xs",
                  open
                    ? "text-emerald-700 dark:text-success"
                    : "text-muted-foreground"
                )}
              >
                {open ? t("manager.share.open") : t("manager.share.closed")}
              </span>
            </span>
            <Switch
              checked={open}
              disabled={toggling}
              onCheckedChange={toggle}
            />
          </label>
          <ConfirmAction
            trigger={
              <Button
                variant="ghost"
                className="-ms-2 h-10 self-start text-muted-foreground"
              >
                <RefreshCwIcon />
                {t("manager.share.regenerate")}
              </Button>
            }
            title={t("manager.share.regenerateTitle")}
            description={t("manager.share.regenerateDescription")}
            confirmLabel={t("manager.share.regenerateConfirm")}
            destructive
            onConfirm={async () => {
              await regenerateInviteCode({ data: { circleId: circle.id } })
              toast.success(t("manager.share.regenerated"))
              await router.invalidate()
            }}
          />
        </div>
      )}
    </section>
  )
}

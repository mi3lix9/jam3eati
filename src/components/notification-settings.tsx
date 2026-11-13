import { useEffect, useRef, useState } from "react"
import { useRouter } from "@tanstack/react-router"
import {
  BellIcon,
  ExternalLinkIcon,
  RefreshCwIcon,
  SendIcon,
} from "lucide-react"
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
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { useFormatDate, useT } from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import { openTelegramLink } from "@/lib/telegram-web-app"
import type { MyNotificationSettings } from "@/server/account/notifications"
import {
  createMyTelegramLink,
  getMyNotificationSettings,
  unlinkMyTelegram,
  updateMyNotificationSettings,
} from "@/server/account/notifications"

type Patch = Parameters<typeof updateMyNotificationSettings>[0]["data"]

/**
 * The signed-in user's notification settings (members and the manager):
 * Telegram link, per-channel switches and the notification language. Data
 * comes from the route loader (getMyNotificationSettings); changes refresh it
 * with router.invalidate().
 */
export function NotificationSettings({
  settings,
}: {
  settings: MyNotificationSettings
}) {
  const t = useT()
  const router = useRouter()
  const [saving, setSaving] = useState<keyof Patch | null>(null)

  async function save(patch: Patch) {
    setSaving(Object.keys(patch)[0] as keyof Patch)
    try {
      await updateMyNotificationSettings({ data: patch })
      await router.invalidate()
      toast.success(t("member.notify.saved"))
    } catch (error) {
      toast.error(errorMessage(t, error))
    } finally {
      setSaving(null)
    }
  }

  const telegramUsable = settings.telegramAvailable && settings.telegram.linked
  const whatsappUsable = settings.whatsappAvailable && !!settings.phone

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BellIcon className="size-4 text-muted-foreground" />
          {t("member.notify.title")}
        </CardTitle>
        <CardDescription>{t("member.notify.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <TelegramLink settings={settings} />
          <FieldSeparator />
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor="notify-telegram">
                {t("member.notify.telegramSwitch")}
              </FieldLabel>
              {!telegramUsable && (
                <FieldDescription>
                  {settings.telegramAvailable
                    ? t("member.notify.telegramSwitchHint")
                    : t("member.notify.telegramUnavailable")}
                </FieldDescription>
              )}
            </FieldContent>
            <Switch
              id="notify-telegram"
              checked={telegramUsable && settings.telegramEnabled}
              disabled={!telegramUsable || saving !== null}
              onCheckedChange={(value) => save({ telegramEnabled: value })}
            />
          </Field>
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor="notify-whatsapp">
                {t("member.notify.whatsappSwitch")}
              </FieldLabel>
              <FieldDescription>
                {whatsappUsable ? (
                  <>
                    {t("member.notify.whatsappHint")}{" "}
                    <span dir="ltr" className="tabular-nums">
                      {settings.phone}
                    </span>
                  </>
                ) : (
                  t("member.notify.whatsappUnavailable")
                )}
              </FieldDescription>
            </FieldContent>
            <Switch
              id="notify-whatsapp"
              checked={whatsappUsable && settings.whatsappEnabled}
              disabled={!whatsappUsable || saving !== null}
              onCheckedChange={(value) => save({ whatsappEnabled: value })}
            />
          </Field>
          <Field orientation="horizontal">
            <FieldLabel htmlFor="notify-locale">
              {t("member.notify.language")}
            </FieldLabel>
            <Select
              value={settings.locale}
              disabled={saving !== null}
              onValueChange={(value) =>
                save({ locale: value === "en" ? "en" : "ar" })
              }
            >
              <SelectTrigger id="notify-locale" className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value="ar">العربية</SelectItem>
                <SelectItem value="en">English</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        </FieldGroup>
      </CardContent>
    </Card>
  )
}

/** Linked state + Unlink, or Connect (deep link to the bot) + refresh. */
function TelegramLink({ settings }: { settings: MyNotificationSettings }) {
  const t = useT()
  const router = useRouter()
  const formatDate = useFormatDate()
  const [pending, setPending] = useState<"connect" | "refresh" | null>(null)
  /** Deep link created for this visit; shown as a button if the tab was blocked. */
  const [link, setLink] = useState<string | null>(null)
  const linked = settings.telegram.linked
  const wasLinked = useRef(linked)

  // Back from Telegram: refresh when the tab regains focus while waiting.
  useEffect(() => {
    if (!link || linked) return
    function onFocus() {
      if (document.visibilityState === "visible") void router.invalidate()
    }
    window.addEventListener("focus", onFocus)
    document.addEventListener("visibilitychange", onFocus)
    return () => {
      window.removeEventListener("focus", onFocus)
      document.removeEventListener("visibilitychange", onFocus)
    }
  }, [link, linked, router])

  useEffect(() => {
    if (linked && !wasLinked.current) {
      toast.success(t("member.notify.linkedToast"))
      setLink(null)
    }
    wasLinked.current = linked
  }, [linked, t])

  if (!settings.telegramAvailable && !linked) {
    return (
      <Field>
        <FieldLabel>{t("member.notify.telegram")}</FieldLabel>
        <FieldDescription>
          {t("member.notify.telegramUnavailable")}
        </FieldDescription>
      </Field>
    )
  }

  async function connect() {
    setPending("connect")
    try {
      const { url } = await createMyTelegramLink()
      setLink(url)
      openTelegramLink(url)
    } catch (error) {
      toast.error(errorMessage(t, error))
    } finally {
      setPending(null)
    }
  }

  async function refresh() {
    setPending("refresh")
    try {
      const fresh = await getMyNotificationSettings()
      if (!fresh.telegram.linked) toast.info(t("member.notify.stillNotLinked"))
      await router.invalidate()
    } catch (error) {
      toast.error(errorMessage(t, error))
    } finally {
      setPending(null)
    }
  }

  if (linked) {
    const { username, linkedAt } = settings.telegram
    return (
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel className="gap-2">
            {t("member.notify.telegram")}
            <Badge variant="secondary">
              {t("member.notify.telegramLinked")}
            </Badge>
          </FieldLabel>
          <FieldDescription>
            {username ? (
              <>
                {t("member.notify.telegramLinkedAs")}{" "}
                <span dir="ltr">@{username}</span>
              </>
            ) : (
              t("member.notify.telegramLinked")
            )}
            {linkedAt &&
              ` · ${t("member.notify.telegramLinkedSince", { date: formatDate(linkedAt) })}`}
          </FieldDescription>
        </FieldContent>
        <UnlinkButton />
      </Field>
    )
  }

  return (
    <Field>
      <FieldContent>
        <FieldLabel className="gap-2">
          {t("member.notify.telegram")}
          <Badge variant="outline">
            {t("member.notify.telegramNotLinked")}
          </Badge>
        </FieldLabel>
        <FieldDescription>{t("member.notify.connectHint")}</FieldDescription>
      </FieldContent>
      <div className="flex flex-wrap gap-2">
        {link ? (
          <>
            <Button asChild>
              <a href={link} target="_blank" rel="noreferrer">
                <ExternalLinkIcon />
                {t("member.notify.openTelegram")}
              </a>
            </Button>
            <Button
              variant="outline"
              disabled={pending !== null}
              onClick={refresh}
            >
              {pending === "refresh" ? <Spinner /> : <RefreshCwIcon />}
              {t("member.notify.connected")}
            </Button>
          </>
        ) : (
          <Button disabled={pending !== null} onClick={connect}>
            {pending === "connect" ? <Spinner /> : <SendIcon />}
            {t("member.notify.connect")}
          </Button>
        )}
      </div>
    </Field>
  )
}

function UnlinkButton() {
  const t = useT()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm">
          {t("member.notify.unlink")}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("member.notify.unlinkTitle")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("member.notify.unlinkDescription")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            onClick={async (event) => {
              event.preventDefault()
              setPending(true)
              try {
                await unlinkMyTelegram()
                await router.invalidate()
                setOpen(false)
                toast.success(t("member.notify.unlinked"))
              } catch (error) {
                toast.error(errorMessage(t, error))
              } finally {
                setPending(false)
              }
            }}
          >
            {pending && <Spinner />}
            {t("member.notify.unlink")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

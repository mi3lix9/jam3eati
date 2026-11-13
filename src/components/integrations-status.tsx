import { useCallback, useEffect, useState } from "react"
import { PlugZapIcon, RefreshCwIcon, SendIcon } from "lucide-react"
import { toast } from "sonner"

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
import { Spinner } from "@/components/ui/spinner"
import { useT } from "@/i18n"
import type { MessageKey } from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import type { IntegrationStatus } from "@/server/manager/integrations"
import {
  getIntegrationStatus,
  sendTestTelegram,
  sendTestWhatsApp,
} from "@/server/manager/integrations"

type Health = "ok" | "warn" | "off"

function StatusBadge({ health, label }: { health: Health; label: string }) {
  return (
    <Badge
      variant={
        health === "ok"
          ? "secondary"
          : health === "warn"
            ? "destructive"
            : "outline"
      }
    >
      {label}
    </Badge>
  )
}

/**
 * Manager only: live health of the WhatsApp gateway (OpenWA) and the Telegram
 * bot, with test-send buttons that message the manager's own number / chat.
 * Checked on mount and on demand, not in the route loader, so the account
 * page never waits on an external service.
 */
export function IntegrationsStatus({
  telegramLinked,
}: {
  telegramLinked: boolean
}) {
  const t = useT()
  const [status, setStatus] = useState<IntegrationStatus | null>(null)
  const [pending, setPending] = useState<
    "check" | "whatsapp" | "telegram" | null
  >("check")

  const check = useCallback(async () => {
    setPending("check")
    try {
      setStatus(await getIntegrationStatus())
    } catch (error) {
      toast.error(errorMessage(t, error))
    } finally {
      setPending(null)
    }
  }, [t])

  useEffect(() => {
    void check()
  }, [check])

  async function testWhatsApp() {
    setPending("whatsapp")
    try {
      const { to } = await sendTestWhatsApp()
      toast.success(t("manager.integrations.testSent", { to }))
    } catch (error) {
      toast.error(errorMessage(t, error))
    } finally {
      setPending(null)
    }
  }

  async function testTelegram() {
    setPending("telegram")
    try {
      await sendTestTelegram()
      toast.success(t("manager.integrations.testSentTelegram"))
    } catch (error) {
      toast.error(errorMessage(t, error))
    } finally {
      setPending(null)
    }
  }

  const wa = status?.whatsapp
  const waHealth: Health = !wa?.configured
    ? "off"
    : wa.reachable && wa.session === "ready"
      ? "ok"
      : "warn"
  const waLabel: MessageKey = !wa?.configured
    ? "manager.integrations.notConfigured"
    : !wa.reachable
      ? "manager.integrations.unreachable"
      : wa.session === "ready"
        ? "manager.integrations.connected"
        : "manager.integrations.sessionNotReady"

  const tgs = status?.telegram
  const tgHealth: Health = !tgs?.configured
    ? "off"
    : tgs.botUsername
      ? "ok"
      : "warn"
  const tgLabel: MessageKey = !tgs?.configured
    ? "manager.integrations.notConfigured"
    : tgs.botUsername
      ? "manager.integrations.connected"
      : "manager.integrations.unreachable"

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <PlugZapIcon className="size-4 text-muted-foreground" />
          {t("manager.integrations.title")}
        </CardTitle>
        <CardDescription>
          {t("manager.integrations.description")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!status ? (
          <div className="flex justify-center py-4">
            <Spinner />
          </div>
        ) : (
          <FieldGroup>
            <Field>
              <FieldContent>
                <FieldLabel className="gap-2">
                  {t("manager.integrations.whatsapp")}
                  <StatusBadge health={waHealth} label={t(waLabel)} />
                </FieldLabel>
                <FieldDescription>
                  {wa?.session === "ready" && wa.phone ? (
                    <>
                      {t("manager.integrations.sendsFrom")}{" "}
                      <span dir="ltr" className="tabular-nums">
                        +{wa.phone}
                      </span>
                    </>
                  ) : wa?.configured ? (
                    <span dir="ltr">
                      {wa.session ? `session: ${wa.session}` : ""}
                      {wa.error ? ` — ${wa.error}` : ""}
                    </span>
                  ) : (
                    t("manager.integrations.whatsappHelp")
                  )}
                </FieldDescription>
              </FieldContent>
              <div>
                <Button
                  variant="outline"
                  disabled={waHealth !== "ok" || pending !== null}
                  onClick={testWhatsApp}
                >
                  {pending === "whatsapp" ? <Spinner /> : <SendIcon />}
                  {t("manager.integrations.sendTest")}
                </Button>
              </div>
            </Field>
            <FieldSeparator />
            <Field>
              <FieldContent>
                <FieldLabel className="gap-2">
                  {t("manager.integrations.telegram")}
                  <StatusBadge health={tgHealth} label={t(tgLabel)} />
                </FieldLabel>
                <FieldDescription>
                  {tgs?.botUsername ? (
                    <span dir="ltr">@{tgs.botUsername}</span>
                  ) : (
                    t("manager.integrations.telegramHelp")
                  )}
                  {tgs?.botUsername &&
                    !telegramLinked &&
                    ` · ${t("manager.integrations.linkFirst")}`}
                </FieldDescription>
              </FieldContent>
              <div>
                <Button
                  variant="outline"
                  disabled={
                    tgHealth !== "ok" || !telegramLinked || pending !== null
                  }
                  onClick={testTelegram}
                >
                  {pending === "telegram" ? <Spinner /> : <SendIcon />}
                  {t("manager.integrations.sendTest")}
                </Button>
              </div>
            </Field>
          </FieldGroup>
        )}
        <div className="mt-4 flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            disabled={pending !== null}
            onClick={check}
          >
            {pending === "check" ? <Spinner /> : <RefreshCwIcon />}
            {t("manager.integrations.recheck")}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

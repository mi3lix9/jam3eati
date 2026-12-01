import { useState } from "react"
import { createFileRoute, useHydrated, useRouter } from "@tanstack/react-router"
import { toast } from "sonner"

import { IntegrationsStatus } from "@/components/integrations-status"
import { NotificationSettings } from "@/components/notification-settings"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { useT } from "@/i18n"
import { authClient } from "@/lib/auth-client"
import { getMyIban, updateMyIban } from "@/server/account/bank"
import { getMyNotificationSettings } from "@/server/account/notifications"
import { errorMessage } from "@/lib/error-message"

/** Matches emailAndPassword.minPasswordLength in src/lib/auth.ts. */
const MIN_PASSWORD_LENGTH = 6

export const Route = createFileRoute("/me/account")({
  loader: async () => {
    const [notifications, bank] = await Promise.all([
      getMyNotificationSettings(),
      getMyIban(),
    ])
    return { notifications, iban: bank.iban }
  },
  component: AccountPage,
})

function AccountPage() {
  const t = useT()
  const { user } = Route.useRouteContext()
  const { notifications: notificationSettings, iban } = Route.useLoaderData()
  const [error, setError] = useState<
    | "member.account.mismatch"
    | "member.account.tooShort"
    | "member.account.failed"
    | null
  >(null)
  const [pending, setPending] = useState(false)
  const hydrated = useHydrated()

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const currentPassword = String(form.get("currentPassword"))
    const newPassword = String(form.get("newPassword"))
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError("member.account.tooShort")
      return
    }
    if (newPassword !== String(form.get("confirmPassword"))) {
      setError("member.account.mismatch")
      return
    }
    setPending(true)
    setError(null)
    const { error: changeError } = await authClient.changePassword({
      currentPassword,
      newPassword,
      revokeOtherSessions: true,
    })
    setPending(false)
    if (changeError) {
      setError("member.account.failed")
      return
    }
    formElement.reset()
    toast.success(t("member.account.success"))
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("member.account.title")}</h1>
      <Card>
        <CardContent>
          <dl className="grid gap-3">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">
                {t("member.account.name")}
              </dt>
              <dd className="font-medium">{user.name}</dd>
            </div>
            {user.username && (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">
                  {t("member.account.username")}
                </dt>
                <dd className="font-medium" dir="ltr">
                  {user.username}
                </dd>
              </div>
            )}
          </dl>
        </CardContent>
      </Card>
      <IbanCard iban={iban} isAdmin={user.role === "admin"} />
      <NotificationSettings settings={notificationSettings} />
      {user.role === "admin" && (
        <IntegrationsStatus
          telegramLinked={notificationSettings.telegram.linked}
        />
      )}
      <Card>
        <CardHeader>
          <CardTitle>{t("member.account.changePassword")}</CardTitle>
        </CardHeader>
        <CardContent>
          {/* method=post: a pre-hydration submit must never put passwords in the URL. */}
          <form method="post" onSubmit={onSubmit}>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="currentPassword">
                  {t("member.account.currentPassword")}
                </FieldLabel>
                <Input
                  id="currentPassword"
                  name="currentPassword"
                  type="password"
                  autoComplete="current-password"
                  dir="ltr"
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="newPassword">
                  {t("member.account.newPassword")}
                </FieldLabel>
                <Input
                  id="newPassword"
                  name="newPassword"
                  type="password"
                  autoComplete="new-password"
                  minLength={MIN_PASSWORD_LENGTH}
                  dir="ltr"
                  required
                />
              </Field>
              <Field data-invalid={error ? true : undefined}>
                <FieldLabel htmlFor="confirmPassword">
                  {t("member.account.confirmPassword")}
                </FieldLabel>
                <Input
                  id="confirmPassword"
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  dir="ltr"
                  required
                  aria-invalid={error ? true : undefined}
                />
                {error && <FieldError>{t(error)}</FieldError>}
              </Field>
              <Button type="submit" size="lg" disabled={pending || !hydrated}>
                {pending && <Spinner />}
                {t("common.save")}
              </Button>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}

function IbanCard({
  iban,
  isAdmin,
}: {
  iban: string | null
  isAdmin: boolean
}) {
  const t = useT()
  const router = useRouter()
  const hydrated = useHydrated()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = String(new FormData(event.currentTarget).get("iban") ?? "")
    setPending(true)
    setError(null)
    try {
      const saved = await updateMyIban({ data: { iban: value } })
      toast.success(
        t(
          saved.iban ? "member.account.ibanSaved" : "member.account.ibanRemoved"
        )
      )
      await router.invalidate()
    } catch (err) {
      setError(errorMessage(t, err))
    } finally {
      setPending(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("member.account.iban")}</CardTitle>
      </CardHeader>
      <CardContent>
        <form method="post" onSubmit={onSubmit}>
          <FieldGroup>
            <Field data-invalid={error ? true : undefined}>
              <FieldLabel htmlFor="iban" className="sr-only">
                {t("member.account.iban")}
              </FieldLabel>
              <Input
                key={iban ?? ""}
                id="iban"
                name="iban"
                defaultValue={iban ?? ""}
                placeholder="SA00 0000 0000 0000 0000 0000"
                autoComplete="off"
                spellCheck={false}
                dir="ltr"
                aria-invalid={error ? true : undefined}
              />
              <FieldDescription>
                {t(
                  isAdmin
                    ? "member.account.ibanHintAdmin"
                    : "member.account.ibanHint"
                )}
              </FieldDescription>
              {error && <FieldError>{error}</FieldError>}
            </Field>
            <Button type="submit" size="lg" disabled={pending || !hydrated}>
              {pending && <Spinner />}
              {t("common.save")}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}

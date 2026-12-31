import { useState } from "react"
import { createFileRoute, useHydrated, useRouter } from "@tanstack/react-router"
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  KeyRoundIcon,
  LandmarkIcon,
  MessageCircleIcon,
} from "lucide-react"
import { toast } from "sonner"

import { BottomSheet } from "@/components/bottom-sheet"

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
import { useLocale, useT } from "@/i18n"
import { authClient } from "@/lib/auth-client"
import { getMyBankAccount, updateMyBankAccount } from "@/server/account/bank"
import { getMyNotificationSettings } from "@/server/account/notifications"
import { errorMessage } from "@/lib/error-message"
import { bankLabel, detectBank } from "@/lib/saudi-banks"
import type { BankAccount } from "@/lib/saudi-banks"
import { normalizeIban } from "@/server/domain"

/** Matches emailAndPassword.minPasswordLength in src/lib/auth.ts. */
const MIN_PASSWORD_LENGTH = 6

export const Route = createFileRoute("/me/account")({
  loader: async () => {
    const [notifications, bankAccount] = await Promise.all([
      getMyNotificationSettings(),
      getMyBankAccount(),
    ])
    return { notifications, bankAccount }
  },
  component: AccountPage,
})

function AccountPage() {
  const t = useT()
  const locale = useLocale()
  const { user } = Route.useRouteContext()
  const { notifications: notificationSettings, bankAccount } =
    Route.useLoaderData()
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

  const isAdmin = user.role === "admin"
  const sections: Record<Section, React.ReactNode> = {
    bank: (
      <BankAccountCard
        key={`${bankAccount?.iban}|${bankAccount?.bankName}`}
        account={bankAccount}
        isAdmin={user.role === "admin"}
      />
    ),
    messages: (
      <>
        <NotificationSettings settings={notificationSettings} />
        {isAdmin && (
          <IntegrationsStatus
            telegramLinked={notificationSettings.telegram.linked}
          />
        )}
      </>
    ),
    password: (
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
    ),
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
      {isAdmin ? (
        <SettingsList
          sections={sections}
          notes={{
            bank: bankAccount
              ? bankLabel(bankAccount, locale)
              : t("member.account.notSet"),
            messages: t(
              notificationSettings.telegram.linked
                ? "member.notify.telegramLinked"
                : "member.notify.telegramNotLinked"
            ),
            password: null,
          }}
        />
      ) : (
        <>
          {sections.bank}
          {sections.messages}
          {sections.password}
        </>
      )}
    </div>
  )
}

type Section = "bank" | "messages" | "password"

const SECTIONS = [
  { id: "bank", title: "member.account.bankTitle", icon: LandmarkIcon },
  { id: "messages", title: "member.notify.title", icon: MessageCircleIcon },
  {
    id: "password",
    title: "member.account.changePassword",
    icon: KeyRoundIcon,
  },
] as const

/** The manager's account: one row per setting, each opening over the page. */
function SettingsList({
  sections,
  notes,
}: {
  sections: Record<Section, React.ReactNode>
  notes: Record<Section, string | null>
}) {
  const t = useT()
  const NextIcon = useLocale() === "ar" ? ChevronLeftIcon : ChevronRightIcon
  const [open, setOpen] = useState<Section | null>(null)
  const current = SECTIONS.find((s) => s.id === open)
  return (
    <>
      <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
        {SECTIONS.map(({ id, title, icon: Icon }) => (
          <li key={id}>
            <button
              type="button"
              onClick={() => setOpen(id)}
              className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-start transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="size-5" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold">{t(title)}</span>
                {notes[id] && (
                  <span className="text-sm text-muted-foreground">
                    {notes[id]}
                  </span>
                )}
              </span>
              <NextIcon className="size-5 shrink-0 text-muted-foreground" />
            </button>
          </li>
        ))}
      </ul>
      <BottomSheet
        open={current !== undefined}
        onClose={() => setOpen(null)}
        title={current && t(current.title)}
      >
        {current &&
          (current.id === "messages" ? (
            <div className="flex flex-col gap-4">{sections.messages}</div>
          ) : (
            // The sheet already has the title and the frame.
            <div className="[&_[data-slot=card-content]]:px-0 [&_[data-slot=card-header]]:hidden [&_[data-slot=card]]:overflow-visible [&_[data-slot=card]]:bg-transparent [&_[data-slot=card]]:py-0 [&_[data-slot=card]]:shadow-none [&_[data-slot=card]]:ring-0">
              {sections[current.id]}
            </div>
          ))}
      </BottomSheet>
    </>
  )
}

/** Canonical form of a complete, valid IBAN; null while it is being typed. */
function validIban(input: string): string | null {
  try {
    return normalizeIban(input)
  } catch {
    return null
  }
}

function BankAccountCard({
  account,
  isAdmin,
}: {
  account: BankAccount | null
  isAdmin: boolean
}) {
  const t = useT()
  const locale = useLocale()
  const router = useRouter()
  const hydrated = useHydrated()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [iban, setIban] = useState(account?.iban ?? "")
  const [bankName, setBankName] = useState(account?.bankName ?? "")
  const complete = validIban(iban)
  const detected = complete && detectBank(complete, locale)

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError(null)
    try {
      const saved = await updateMyBankAccount({ data: { iban, bankName } })
      toast.success(
        t(saved ? "member.account.ibanSaved" : "member.account.ibanRemoved")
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
        <CardTitle>{t("member.account.bankTitle")}</CardTitle>
      </CardHeader>
      <CardContent>
        <form method="post" onSubmit={onSubmit}>
          <FieldGroup>
            <Field data-invalid={error ? true : undefined}>
              <FieldLabel htmlFor="iban">{t("member.account.iban")}</FieldLabel>
              <Input
                id="iban"
                name="iban"
                value={iban}
                onChange={(event) => {
                  const next = event.target.value
                  // A typed name belongs to the previous IBAN's bank.
                  if (complete && validIban(next) !== complete) setBankName("")
                  setIban(next)
                }}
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
            <Field>
              <FieldLabel htmlFor="bankName">
                {t("member.account.bankName")}
              </FieldLabel>
              <Input
                id="bankName"
                name="bankName"
                value={bankName}
                onChange={(event) => setBankName(event.target.value)}
                placeholder={detected ?? undefined}
                maxLength={60}
                autoComplete="off"
              />
              <FieldDescription>
                {t(
                  complete && !detected
                    ? "member.account.bankNameUnknown"
                    : "member.account.bankNameHint"
                )}
              </FieldDescription>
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

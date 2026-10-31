import { useEffect, useState } from "react"
import {
  Link,
  createFileRoute,
  notFound,
  useHydrated,
  useRouter,
} from "@tanstack/react-router"
import type { ErrorComponentProps } from "@tanstack/react-router"
import {
  CalendarRangeIcon,
  EyeIcon,
  EyeOffIcon,
  HandCoinsIcon,
  LinkIcon,
  LockIcon,
  RepeatIcon,
  RotateCwIcon,
  UsersRoundIcon,
} from "lucide-react"
import { cn } from "cn"
import { toast } from "sonner"

import { LanguageSwitch, ThemeToggle } from "@/components/app-header"
import { BrandMark } from "@/components/brand"
import {
  MembershipStatusBadge,
  membershipStatusIcon,
} from "@/components/membership-status"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import {
  formatMoneyIn,
  formatMonthIn,
  useCount,
  useFormatMoney,
  useFormatMonth,
  useFormatNumber,
  useLocale,
  useT,
} from "@/i18n"
import { authClient } from "@/lib/auth-client"
import { errorMessage } from "@/lib/error-message"
import { getAppOrigin } from "@/lib/origin"
import { normalizeSaudiPhone } from "@/server/domain"
import type { RegistrationInfo } from "@/server/public/registration"
import {
  getRegistrationInfo,
  registerAsCurrentUser,
  registerForCircle,
} from "@/server/public/registration"

import {
  SlotPicker,
  clampSelection,
  selectedCount,
  selectedMonths,
} from "@/components/slot-picker"
import type { Selection } from "@/components/slot-picker"

export const Route = createFileRoute("/j/$inviteCode")({
  loader: async ({ params }) => {
    const code = params.inviteCode
    if (code.length < 4 || code.length > 32) throw notFound()
    try {
      const [info, origin] = await Promise.all([
        getRegistrationInfo({ data: { inviteCode: code } }),
        getAppOrigin(),
      ])
      return { info, origin }
    } catch (error) {
      if (error instanceof Error && error.message === "not_found")
        throw notFound()
      throw error
    }
  },
  // WhatsApp/Telegram link previews read these (always Arabic: the audience).
  head: ({ loaderData, params }) => {
    if (!loaderData) return { meta: [{ title: "رابط غير صالح · جمعيتي" }] }
    const { info, origin } = loaderData
    const title = `${info.name} · جمعيتي`
    const description = `سجّل حصتك: ${formatMoneyIn("ar", info.baseAmount)} شهريًا لمدة ${info.durationMonths} شهرًا، وتستلم ${formatMoneyIn("ar", info.calculator.payoutPerSlot)} في الشهر الذي تختاره (${formatMonthIn("ar", info.startMonth)} – ${formatMonthIn("ar", info.calculator.endMonth)}).`
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: `${origin}/j/${params.inviteCode}` },
        { property: "og:image", content: `${origin}/og.png` },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    }
  },
  component: RegistrationPage,
  pendingComponent: RegistrationSkeleton,
  notFoundComponent: InviteNotFound,
  errorComponent: RegistrationError,
})

function PublicShell({ children }: { children: React.ReactNode }) {
  const t = useT()
  return (
    <div className="mx-auto flex min-h-svh w-full max-w-xl flex-col px-4">
      <header className="flex h-15 items-center gap-2">
        <Link to="/" className="flex items-center gap-2 font-bold">
          <BrandMark className="size-8" />
          <span className="text-lg">{t("app.name")}</span>
        </Link>
        <div className="ms-auto flex items-center">
          <ThemeToggle />
          <LanguageSwitch />
        </div>
      </header>
      {children}
    </div>
  )
}

function storageKey(code: string) {
  return `jam3eati:pick:${code}`
}

type FieldName = "name" | "phone" | "password"

function RegistrationPage() {
  const t = useT()
  const router = useRouter()
  const hydrated = useHydrated()
  const { inviteCode } = Route.useParams()
  const { info } = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  const formatMoney = useFormatMoney()

  const [selection, setSelection] = useState<Selection>({})
  const [pending, setPending] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({})
  const [phoneTaken, setPhoneTaken] = useState(false)

  // Fresh availability (after a failed submit) may no longer fit the pick.
  useEffect(() => {
    setSelection((current) => clampSelection(current, info.months))
  }, [info.months])

  // Restore the pick after "log in and continue" brings the visitor back.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storageKey(inviteCode))
      if (saved)
        setSelection(
          clampSelection(JSON.parse(saved) as Selection, info.months)
        )
    } catch {
      // Ignore unreadable storage.
    }
    // Only on first load of this link, not on every availability refresh.
  }, [inviteCode])

  function updateSelection(next: Selection) {
    setSelection(next)
    try {
      sessionStorage.setItem(storageKey(inviteCode), JSON.stringify(next))
    } catch {
      // Ignore: the pick just won't survive a reload.
    }
  }

  const count = selectedCount(selection)
  const max = info.maxSlotsPerPerson ?? Infinity
  const loginHref = `/login?redirect=${encodeURIComponent(`/j/${inviteCode}`)}`
  // A rejected member may send a new request while registration is open.
  const reapply = info.viewer?.status === "rejected" && info.canRegister
  const showForm = info.canRegister && (!info.viewer || reapply)

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (count === 0) {
      toast.error(t("public.cta.pickFirst"))
      document.getElementById("slots")?.scrollIntoView({ behavior: "smooth" })
      return
    }
    const months = selectedMonths(selection)
    let fields: { name: string; phone: string; password: string } | null = null
    if (!user) {
      const form = new FormData(event.currentTarget)
      fields = {
        name: String(form.get("name") ?? "").trim(),
        phone: String(form.get("phone") ?? "").trim(),
        password: String(form.get("password") ?? ""),
      }
      const next: Partial<Record<FieldName, string>> = {}
      if (fields.name.length < 2 || fields.name.length > 80)
        next.name = t("public.form.nameInvalid")
      try {
        normalizeSaudiPhone(fields.phone)
      } catch {
        next.phone = t("error.invalid_phone")
      }
      if (fields.password.length < 6 || fields.password.length > 128) {
        next.password = t("public.form.passwordInvalid")
      }
      setErrors(next)
      setPhoneTaken(false)
      const first = (["name", "phone", "password"] as const).find(
        (f) => next[f]
      )
      if (first) {
        document.getElementById(`reg-${first}`)?.focus()
        return
      }
    }

    setPending(true)
    try {
      const result = fields
        ? await registerForCircle({ data: { inviteCode, ...fields, months } })
        : await registerAsCurrentUser({ data: { inviteCode, months } })
      sessionStorage.removeItem(storageKey(inviteCode))
      if (!result.signedIn) {
        toast.success(t("public.done.signInToFollow"))
        await router.navigate({ to: "/login", search: { redirect: "/me" } })
        return
      }
      await router.invalidate()
      await router.navigate({
        to: "/me/circles/$membershipId",
        params: { membershipId: result.membershipId },
        search: { welcome: true },
      })
    } catch (error) {
      const code = error instanceof Error ? error.message : ""
      if (code === "phone_taken") {
        setPhoneTaken(true)
        document.getElementById("reg-phone")?.focus()
      } else if (code === "invalid_phone") {
        setErrors({ phone: t("error.invalid_phone") })
        document.getElementById("reg-phone")?.focus()
      } else {
        toast.error(errorMessage(t, error))
        if (
          [
            "slot_full",
            "registration_closed",
            "month_out_of_range",
            "already_registered",
          ].includes(code)
        ) {
          await router.invalidate()
        }
      }
    } finally {
      setPending(false)
    }
  }

  return (
    <PublicShell>
      <main className={cn("flex flex-col gap-6 pb-10", showForm && "pb-40")}>
        <CircleHero info={info} />

        {info.viewer && !reapply ? (
          <ViewerStatus viewer={info.viewer} />
        ) : !info.canRegister ? (
          <ClosedNotice info={info} loginHref={user ? null : loginHref} />
        ) : (
          <form
            id="register-form"
            method="post"
            noValidate
            onSubmit={onSubmit}
            className="flex flex-col gap-6"
          >
            {reapply && (
              <Alert className="border-warning/40 bg-warning/10">
                <AlertDescription>
                  {t("public.viewer.reapply")}
                </AlertDescription>
              </Alert>
            )}
            <section id="slots" className="flex scroll-mt-4 flex-col gap-3">
              <SectionTitle
                step={1}
                title={t("public.slots.title")}
                description={t("public.slots.description", {
                  amount: formatMoney(info.baseAmount),
                  payout: formatMoney(info.calculator.payoutPerSlot),
                })}
              />
              {info.maxSlotsPerPerson !== null && (
                <p className="rounded-xl bg-secondary px-3 py-2 text-sm text-secondary-foreground">
                  {t("public.slots.max", { max: info.maxSlotsPerPerson })}
                </p>
              )}
              <SlotPicker
                months={info.months}
                slotsPerMonth={info.slotsPerMonth}
                selection={selection}
                onChange={updateSelection}
                remaining={max - count}
                disabled={pending}
              />
            </section>

            <section className="flex flex-col gap-3">
              <SectionTitle
                step={2}
                title={
                  user
                    ? t("public.account.signedInTitle")
                    : t("public.form.title")
                }
                description={user ? undefined : t("public.form.description")}
              />
              {user ? (
                <SignedInCard name={user.name} username={user.username} />
              ) : (
                <div className="flex flex-col gap-4 rounded-2xl border bg-card p-4">
                  <AccountFields
                    errors={errors}
                    phoneTaken={phoneTaken}
                    loginHref={loginHref}
                    onEdit={(field) => {
                      setErrors((e) => ({ ...e, [field]: undefined }))
                      if (field === "phone") setPhoneTaken(false)
                    }}
                  />
                  <p className="text-center text-sm text-muted-foreground">
                    {t("public.form.haveAccount")}{" "}
                    <a
                      href={loginHref}
                      className="font-medium text-primary underline-offset-4 hover:underline"
                    >
                      {t("public.form.signIn")}
                    </a>
                  </p>
                </div>
              )}
            </section>
          </form>
        )}
      </main>
      {showForm && (
        <SummaryBar
          info={info}
          count={count}
          pending={pending}
          disabled={!hydrated}
        />
      )}
    </PublicShell>
  )
}

function SectionTitle({
  step,
  title,
  description,
}: {
  step: number
  title: string
  description?: string
}) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground tabular-nums">
        {step}
      </span>
      <div className="flex flex-col gap-1">
        <h2 className="text-lg leading-7 font-bold">{title}</h2>
        {description && (
          <p className="text-sm leading-6 text-muted-foreground">
            {description}
          </p>
        )}
      </div>
    </div>
  )
}

/** Name, numbers and a fill meter; the first thing seen in the WhatsApp tab. */
function CircleHero({ info }: { info: RegistrationInfo }) {
  const t = useT()
  const formatMoney = useFormatMoney()
  const formatMonth = useFormatMonth()
  const formatNumber = useFormatNumber()
  const count = useCount()
  const locale = useLocale()
  const taken = info.months.reduce((n, m) => n + m.taken, 0)
  const total = info.calculator.totalSlots
  const free = total - taken

  return (
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-teal-700 to-teal-900 p-5 text-white shadow-lg shadow-teal-900/15 dark:from-teal-800 dark:to-teal-950">
      <div
        aria-hidden
        className="absolute -end-16 -top-16 size-48 rounded-full border-[28px] border-white/5"
      />
      <p className="text-sm text-white/75">{t("public.hero.invited")}</p>
      <h1 className="mt-1 text-2xl leading-tight font-bold text-balance">
        {info.name}
      </h1>

      <div className="mt-5 grid grid-cols-2 gap-2.5">
        <HeroStat
          icon={<RepeatIcon />}
          label={t("public.hero.monthly")}
          value={formatMoney(info.baseAmount)}
        />
        <HeroStat
          icon={<HandCoinsIcon />}
          label={t("public.hero.payout")}
          value={formatMoney(info.calculator.payoutPerSlot)}
          highlight
        />
        <HeroStat
          icon={<CalendarRangeIcon />}
          label={t("public.hero.duration")}
          value={count("month", info.durationMonths)}
        />
        <HeroStat
          icon={<UsersRoundIcon />}
          label={t("public.hero.slotsLeft")}
          value={t("public.hero.slotsLeftValue", {
            free: formatNumber(free),
            total: formatNumber(total),
          })}
        />
      </div>

      <div className="mt-4 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="text-white/75">{t("public.hero.period")}</span>
          <span className="font-medium">
            {formatMonth(info.startMonth)} {locale === "ar" ? "←" : "→"}{" "}
            {formatMonth(info.calculator.endMonth)}
          </span>
        </div>
        <div
          className="h-2 overflow-hidden rounded-full bg-white/15"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={taken}
          aria-label={t("public.hero.slotsLeft")}
        >
          <div
            className="h-full rounded-full bg-amber-300"
            style={{ width: `${total ? (taken / total) * 100 : 0}%` }}
          />
        </div>
      </div>
    </section>
  )
}

function HeroStat({
  icon,
  label,
  value,
  highlight,
}: {
  icon: React.ReactNode
  label: string
  value: string
  highlight?: boolean
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-2xl bg-white/10 p-3 [&_svg]:size-4",
        highlight && "bg-white/15 ring-1 ring-amber-300/50"
      )}
    >
      <span className="flex items-center gap-1.5 text-xs text-white/75">
        {icon}
        {label}
      </span>
      <span
        className={cn(
          "text-lg font-bold tabular-nums",
          highlight && "text-amber-200"
        )}
      >
        {value}
      </span>
    </div>
  )
}

function ViewerStatus({
  viewer,
}: {
  viewer: NonNullable<RegistrationInfo["viewer"]>
}) {
  const t = useT()
  const Icon = membershipStatusIcon[viewer.status]
  return (
    <section className="flex flex-col items-center gap-3 rounded-2xl border bg-card p-6 text-center">
      <span
        className={cn(
          "flex size-14 items-center justify-center rounded-full [&_svg]:size-7",
          viewer.status === "pending" &&
            "bg-warning/15 text-amber-700 dark:text-warning",
          viewer.status === "approved" &&
            "bg-success/15 text-emerald-700 dark:text-success",
          viewer.status === "rejected" && "bg-destructive/10 text-destructive"
        )}
      >
        <Icon />
      </span>
      <MembershipStatusBadge status={viewer.status} />
      <h2 className="text-lg font-bold">
        {t(`public.viewer.${viewer.status}.title`)}
      </h2>
      <p className="text-sm leading-6 text-muted-foreground">
        {t(`public.viewer.${viewer.status}.description`)}
      </p>
      <Button className="mt-1 h-12 w-full text-base" asChild>
        <Link
          to="/me/circles/$membershipId"
          params={{ membershipId: viewer.membershipId }}
        >
          {t("public.viewer.open")}
        </Link>
      </Button>
    </section>
  )
}

function ClosedNotice({
  info,
  loginHref,
}: {
  info: RegistrationInfo
  loginHref: string | null
}) {
  const t = useT()
  const full = info.registrationOpen && info.months.every((m) => m.free === 0)
  return (
    <section className="flex flex-col items-center gap-3 rounded-2xl border bg-card p-6 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg]:size-7">
        {full ? <UsersRoundIcon /> : <LockIcon />}
      </span>
      <h2 className="text-lg font-bold">
        {t(full ? "public.closed.fullTitle" : "public.closed.title")}
      </h2>
      <p className="text-sm leading-6 text-muted-foreground">
        {t(
          full ? "public.closed.fullDescription" : "public.closed.description"
        )}
      </p>
      {loginHref && (
        <Button variant="outline" className="mt-1 h-11 w-full" asChild>
          <a href={loginHref}>{t("public.closed.signIn")}</a>
        </Button>
      )}
    </section>
  )
}

function SignedInCard({
  name,
  username,
}: {
  name: string
  username: string | null
}) {
  const t = useT()
  const router = useRouter()
  return (
    <div className="flex items-center gap-3 rounded-2xl border bg-card p-4">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary text-lg font-semibold text-secondary-foreground">
        {name.trim().charAt(0)}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-semibold">{name}</span>
        {username && (
          <span
            dir="ltr"
            className="text-end text-sm text-muted-foreground tabular-nums rtl:text-start"
          >
            {username}
          </span>
        )}
      </div>
      <Button
        type="button"
        variant="ghost"
        className="h-10 text-muted-foreground"
        onClick={async () => {
          await authClient.signOut()
          await router.invalidate()
        }}
      >
        {t("public.account.notYou")}
      </Button>
    </div>
  )
}

function AccountFields({
  errors,
  phoneTaken,
  loginHref,
  onEdit,
}: {
  errors: Partial<Record<FieldName, string>>
  phoneTaken: boolean
  loginHref: string
  onEdit: (field: FieldName) => void
}) {
  const t = useT()
  const [phone, setPhone] = useState("")
  const [showPassword, setShowPassword] = useState(false)

  let normalized: string | null = null
  try {
    normalized = phone.trim() ? normalizeSaudiPhone(phone) : null
  } catch {
    normalized = null
  }

  return (
    <FieldGroup className="gap-4">
      <Field data-invalid={!!errors.name || undefined}>
        <FieldLabel htmlFor="reg-name">{t("public.form.name")}</FieldLabel>
        <Input
          id="reg-name"
          name="name"
          autoComplete="name"
          required
          minLength={2}
          maxLength={80}
          className="h-12 rounded-xl px-3.5"
          aria-invalid={!!errors.name || undefined}
          onChange={() => onEdit("name")}
        />
        {errors.name && <FieldError>{errors.name}</FieldError>}
      </Field>

      <Field data-invalid={!!errors.phone || phoneTaken || undefined}>
        <FieldLabel htmlFor="reg-phone">{t("public.form.phone")}</FieldLabel>
        <Input
          id="reg-phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          placeholder="05XXXXXXXX"
          required
          className="h-12 rounded-xl px-3.5 text-start tabular-nums rtl:text-end"
          aria-invalid={!!errors.phone || phoneTaken || undefined}
          value={phone}
          onChange={(e) => {
            setPhone(e.currentTarget.value)
            onEdit("phone")
          }}
        />
        {errors.phone ? (
          <FieldError>{errors.phone}</FieldError>
        ) : phoneTaken ? null : (
          <FieldDescription>
            {normalized
              ? t("public.form.phoneSavedAs", { phone: normalized })
              : t("public.form.phoneHint")}
          </FieldDescription>
        )}
        {phoneTaken && (
          <Alert className="border-warning/40 bg-warning/10">
            <AlertTitle>{t("public.form.phoneTakenTitle")}</AlertTitle>
            <AlertDescription className="flex flex-col gap-3">
              {t("public.form.phoneTakenDescription")}
              <Button className="h-11 w-full" asChild>
                <a href={loginHref}>{t("public.form.signInContinue")}</a>
              </Button>
            </AlertDescription>
          </Alert>
        )}
      </Field>

      <Field data-invalid={!!errors.password || undefined}>
        <FieldLabel htmlFor="reg-password">
          {t("public.form.password")}
        </FieldLabel>
        <div className="relative">
          <Input
            id="reg-password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            dir="ltr"
            required
            minLength={6}
            maxLength={128}
            className="h-12 rounded-xl pr-12 pl-3.5 rtl:pr-3.5 rtl:pl-12"
            aria-invalid={!!errors.password || undefined}
            onChange={() => onEdit("password")}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute inset-y-0 end-1 my-auto size-10 text-muted-foreground"
            aria-label={t(
              showPassword
                ? "public.form.hidePassword"
                : "public.form.showPassword"
            )}
            aria-pressed={showPassword}
            onClick={() => setShowPassword((v) => !v)}
          >
            {showPassword ? <EyeOffIcon /> : <EyeIcon />}
          </Button>
        </div>
        {errors.password ? (
          <FieldError>{errors.password}</FieldError>
        ) : (
          <FieldDescription>{t("public.form.passwordHint")}</FieldDescription>
        )}
      </Field>
    </FieldGroup>
  )
}

/** Pinned to the bottom: what the pick costs and pays, plus the one CTA. */
function SummaryBar({
  info,
  count,
  pending,
  disabled,
}: {
  info: RegistrationInfo
  count: number
  pending: boolean
  disabled: boolean
}) {
  const t = useT()
  const formatMoney = useFormatMoney()
  const countOf = useCount()
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/90 pb-safe shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.15)] backdrop-blur-md supports-backdrop-filter:bg-background/80">
      <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
        <div className="flex min-w-0 flex-1 flex-col">
          {count === 0 ? (
            <span className="text-sm leading-5 text-muted-foreground">
              {t("public.cta.pickFirst")}
            </span>
          ) : (
            <>
              <span className="text-xs text-muted-foreground">
                {t("public.cta.selected", { slots: countOf("slot", count) })}
              </span>
              <span className="text-base leading-6 font-bold tabular-nums">
                {formatMoney(count * info.baseAmount)}
              </span>
              <span className="text-xs text-emerald-700 tabular-nums dark:text-emerald-400">
                {t("public.cta.payout", {
                  amount: formatMoney(count * info.calculator.payoutPerSlot),
                })}
              </span>
            </>
          )}
        </div>
        <Button
          type="submit"
          form="register-form"
          className="h-12 shrink-0 rounded-xl px-6 text-base"
          disabled={disabled || pending || count === 0}
        >
          {pending && <Spinner />}
          {t("public.cta.submit")}
        </Button>
      </div>
    </div>
  )
}

function RegistrationSkeleton() {
  return (
    <PublicShell>
      <div className="flex flex-col gap-6">
        <Skeleton className="h-64 rounded-3xl" />
        <Skeleton className="h-6 w-2/3" />
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-16 rounded-2xl" />
        ))}
      </div>
    </PublicShell>
  )
}

function InviteNotFound() {
  const t = useT()
  return (
    <PublicShell>
      <section className="mt-8 flex flex-col items-center gap-3 rounded-2xl border bg-card p-8 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg]:size-7">
          <LinkIcon />
        </span>
        <h1 className="text-lg font-bold">{t("public.notFound.title")}</h1>
        <p className="text-sm leading-6 text-muted-foreground">
          {t("public.notFound.description")}
        </p>
      </section>
    </PublicShell>
  )
}

function RegistrationError({ error, reset }: ErrorComponentProps) {
  const t = useT()
  const router = useRouter()
  return (
    <PublicShell>
      <Alert variant="destructive" className="mt-8">
        <AlertTitle>{t("page.error.title")}</AlertTitle>
        <AlertDescription className="flex flex-col gap-3">
          {errorMessage(t, error)}
          <Button
            variant="outline"
            className="h-11"
            onClick={async () => {
              reset()
              await router.invalidate()
            }}
          >
            <RotateCwIcon />
            {t("page.error.retry")}
          </Button>
        </AlertDescription>
      </Alert>
    </PublicShell>
  )
}

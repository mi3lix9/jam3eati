import { useState } from "react"
import {
  createFileRoute,
  redirect,
  useHydrated,
  useRouter,
} from "@tanstack/react-router"
import { EyeIcon, EyeOffIcon } from "lucide-react"
import { z } from "zod"

import { LanguageSwitch, ThemeToggle } from "@/components/app-header"
import { BrandMark } from "@/components/brand"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { useT } from "@/i18n"
import { authClient } from "@/lib/auth-client"
import { normalizeSaudiPhone } from "@/server/domain"

/**
 * Members sign in with the phone they registered with, stored normalized
 * (05XXXXXXXX), so "+966 55…" or Arabic digits must match too. Anything that
 * isn't a Saudi mobile is a plain username, like the manager's.
 */
function toUsername(input: string): string {
  try {
    return normalizeSaudiPhone(input)
  } catch {
    return input.trim().toLowerCase()
  }
}

/** Only same-site paths ("/j/abc"), never "//evil.com" or absolute URLs. */
function safeRedirect(target: string | undefined): string | undefined {
  return target && /^\/(?!\/)/.test(target) ? target : undefined
}

export const Route = createFileRoute("/login")({
  validateSearch: z.object({ redirect: z.string().optional() }),
  beforeLoad: ({ context, search }) => {
    if (context.user)
      throw redirect({ href: safeRedirect(search.redirect) ?? "/" })
  },
  head: () => ({ meta: [{ title: "تسجيل الدخول · جمعيتي" }] }),
  component: LoginPage,
})

function LoginPage() {
  const t = useT()
  const router = useRouter()
  const search = Route.useSearch()
  /** "invalid" credentials, or "rate_limited" after too many tries. */
  const [error, setError] = useState<"invalid" | "rate_limited" | null>(null)
  const [pending, setPending] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const hydrated = useHydrated()

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setPending(true)
    setError(null)
    const { error: signInError } = await authClient.signIn.username({
      username: toUsername(String(form.get("username"))),
      password: String(form.get("password")),
    })
    if (signInError) {
      setPending(false)
      setError(signInError.status === 429 ? "rate_limited" : "invalid")
      return
    }
    await router.invalidate()
    router.history.push(safeRedirect(search.redirect) ?? "/")
  }

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-md flex-col px-4">
      <header className="flex h-15 items-center justify-end">
        <ThemeToggle />
        <LanguageSwitch />
      </header>
      <main className="flex flex-1 flex-col justify-center gap-8 pb-16">
        <div className="flex flex-col items-center gap-3 text-center">
          <BrandMark className="size-16 drop-shadow-sm" />
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold">{t("app.name")}</h1>
            <p className="text-muted-foreground">{t("app.tagline")}</p>
          </div>
        </div>
        <div className="rounded-3xl border bg-card p-5 shadow-sm sm:p-6">
          <h2 className="mb-5 text-lg font-bold">{t("auth.title")}</h2>
          {/* method=post: a pre-hydration submit must never put passwords in the URL. */}
          <form method="post" onSubmit={onSubmit}>
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="username">{t("auth.username")}</FieldLabel>
                <Input
                  id="username"
                  name="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  dir="ltr"
                  placeholder="05XXXXXXXX"
                  className="h-12 rounded-xl px-3.5 rtl:text-end"
                  required
                />
              </Field>
              <Field data-invalid={!!error || undefined}>
                <FieldLabel htmlFor="password">{t("auth.password")}</FieldLabel>
                <div className="relative">
                  <Input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    dir="ltr"
                    className="h-12 rounded-xl pr-12 pl-3.5 rtl:pr-3.5 rtl:pl-12"
                    required
                    aria-invalid={!!error || undefined}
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
                {error && (
                  <FieldError>
                    {t(
                      error === "invalid"
                        ? "auth.invalid"
                        : "error.rate_limited"
                    )}
                  </FieldError>
                )}
              </Field>
              <Button
                type="submit"
                className="mt-1 h-12 rounded-xl text-base"
                disabled={pending || !hydrated}
              >
                {pending && <Spinner />}
                {t("auth.submit")}
              </Button>
            </FieldGroup>
          </form>
        </div>
        <p className="text-center text-sm leading-6 text-muted-foreground">
          {t("auth.noAccount")}
        </p>
      </main>
    </div>
  )
}

import { useEffect, useState } from "react"
import { createFileRoute } from "@tanstack/react-router"
import {
  ExternalLinkIcon,
  KeyRoundIcon,
  LinkIcon,
  RotateCwIcon,
  SendIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { z } from "zod"

import { BrandMark } from "@/components/brand"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Spinner } from "@/components/ui/spinner"
import { setLocale, useT } from "@/i18n"
import { authClient } from "@/lib/auth-client"
import { errorMessage } from "@/lib/error-message"
import {
  loadTelegramWebApp,
  markTelegramMiniApp,
  telegramWebApp,
} from "@/lib/telegram-web-app"
import type { TelegramWebApp } from "@/lib/telegram-web-app"

/**
 * Telegram Mini App entry (the bot's menu button and "Open in app" buttons
 * open `/tg` or `/tg?to=/me/circles/<id>`). Signs in with Telegram's signed
 * initData (POST /api/auth/telegram/mini-app, src/lib/telegram-auth.ts), then
 * goes to `to` or the user's home with a full load so the new cookie applies.
 */

/** Same-site paths only ("/me/circles/x"), never "//evil.com" or URLs. */
function safeTo(target: string | undefined): string | undefined {
  // Browsers strip tabs/newlines and treat "\\" as "/", so "/\t/evil.com"
  // would become "//evil.com". Allow printable, same-origin paths only.
  if (!target || !/^\/(?![/\\])[\x21-\x7e]*$/.test(target)) return undefined
  if (target.includes("\\")) return undefined
  return target
}

export const Route = createFileRoute("/tg")({
  validateSearch: z.object({ to: z.string().optional() }),
  head: () => ({ meta: [{ title: "جمعيتي" }] }),
  component: TelegramMiniAppPage,
})

type State =
  | { kind: "loading" }
  | { kind: "notInTelegram" }
  | { kind: "notLinked" }
  | { kind: "noSession"; url: string }
  | { kind: "error"; error: unknown }

/** "lang" cookie not chosen yet: follow Telegram's language once. */
async function adoptTelegramLanguage(webApp: TelegramWebApp) {
  if (/(?:^|;\s*)lang=/.test(document.cookie)) return
  const code = webApp.initDataUnsafe.user?.language_code
  if (code && !code.startsWith("ar")) await setLocale({ data: "en" })
}

function TelegramMiniAppPage() {
  const t = useT()
  const { to } = Route.useSearch()
  const { user } = Route.useRouteContext()
  /** Already signed in (a normal browser tab): where to go without Telegram. */
  const signedInHome = user
    ? user.role === "admin"
      ? "/manager"
      : "/me"
    : null
  const [state, setState] = useState<State>({ kind: "loading" })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let stopped = false
    // A function, so narrowing doesn't assume it can't change while awaiting.
    const cancelled = () => stopped
    async function signIn() {
      const webApp = await loadTelegramWebApp()
      if (cancelled()) return
      if (!webApp) {
        // Opened in a normal browser: signed-in users just continue.
        if (signedInHome) {
          window.location.replace(safeTo(to) ?? signedInHome)
        } else {
          setState({ kind: "notInTelegram" })
        }
        return
      }
      markTelegramMiniApp()
      webApp.ready()
      webApp.expand()

      const { data, error } = await authClient.telegram.miniApp({
        initData: webApp.initData,
      })
      if (cancelled()) return
      if (error) {
        setState(
          error.code === "telegram_not_linked"
            ? { kind: "notLinked" }
            : {
                kind: "error",
                error: new Error(
                  error.status === 429 ? "rate_limited" : (error.code ?? "")
                ),
              }
        )
        return
      }
      const target = safeTo(to) ?? data.home
      // Telegram Web runs Mini Apps in a cross-site iframe, where the
      // SameSite=Lax session cookie is dropped: check it actually stuck.
      const session = await authClient.getSession()
      if (cancelled()) return
      if (!session.data) {
        setState({
          kind: "noSession",
          url: new URL(target, window.location.origin).toString(),
        })
        return
      }
      await adoptTelegramLanguage(webApp).catch(() => {})
      window.location.replace(target)
    }
    signIn().catch((error: unknown) => {
      if (!cancelled()) setState({ kind: "error", error })
    })
    return () => {
      stopped = true
    }
  }, [attempt, to, signedInHome])

  const loginHref = `/login${to && safeTo(to) ? `?redirect=${encodeURIComponent(to)}` : ""}`

  if (state.kind === "loading") {
    return (
      <Shell>
        <div
          className="flex flex-col items-center gap-3 py-10 text-muted-foreground"
          role="status"
        >
          <Spinner className="size-6" />
          {t("tg.signingIn")}
        </div>
      </Shell>
    )
  }

  if (state.kind === "notInTelegram") {
    return (
      <Shell>
        <Message
          icon={<SendIcon />}
          title={t("tg.notInTelegram.title")}
          description={t("tg.notInTelegram.description")}
        >
          <Button className="h-11 px-5" asChild>
            <a href={loginHref}>
              <KeyRoundIcon />
              {t("tg.signInWithPassword")}
            </a>
          </Button>
        </Message>
      </Shell>
    )
  }

  if (state.kind === "notLinked") {
    return (
      <Shell>
        <Message
          icon={<LinkIcon />}
          title={t("tg.notLinked.title")}
          description={t("tg.notLinked.description")}
        >
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              className="h-11 px-5"
              onClick={() => telegramWebApp()?.close()}
            >
              <SendIcon />
              {t("tg.backToChat")}
            </Button>
            <Button variant="outline" className="h-11 px-5" asChild>
              <a href={loginHref}>
                <KeyRoundIcon />
                {t("tg.signInWithPassword")}
              </a>
            </Button>
          </div>
        </Message>
      </Shell>
    )
  }

  if (state.kind === "noSession") {
    return (
      <Shell>
        <Message
          icon={<ExternalLinkIcon />}
          title={t("tg.noSession.title")}
          description={t("tg.noSession.description")}
        >
          <Button
            className="h-11 px-5"
            onClick={() => {
              const webApp = telegramWebApp()
              if (webApp) webApp.openLink(state.url)
              else window.open(state.url, "_blank")
            }}
          >
            <ExternalLinkIcon />
            {t("tg.openInBrowser")}
          </Button>
        </Message>
      </Shell>
    )
  }

  return (
    <Shell>
      <Message
        icon={<TriangleAlertIcon />}
        title={t("tg.error.title")}
        description={errorMessage(t, state.error)}
      >
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            className="h-11 px-5"
            onClick={() => {
              setState({ kind: "loading" })
              setAttempt((n) => n + 1)
            }}
          >
            <RotateCwIcon />
            {t("tg.retry")}
          </Button>
          <Button variant="outline" className="h-11 px-5" asChild>
            <a href={loginHref}>
              <KeyRoundIcon />
              {t("tg.signInWithPassword")}
            </a>
          </Button>
        </div>
      </Message>
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  const t = useT()
  return (
    <main className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center gap-6 p-6">
      <div className="flex items-center gap-2 font-semibold">
        <BrandMark className="size-7" />
        {t("app.name")}
      </div>
      {children}
    </main>
  )
}

function Message({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <Empty className="w-full rounded-2xl border bg-card">
      <EmptyHeader>
        <EmptyMedia variant="icon">{icon}</EmptyMedia>
        <EmptyTitle className="text-lg">{title}</EmptyTitle>
        <EmptyDescription className="leading-6">{description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>{children}</EmptyContent>
    </Empty>
  )
}

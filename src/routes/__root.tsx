import { useEffect } from "react"
import {
  HeadContent,
  Link,
  ScriptOnce,
  Scripts,
  createRootRoute,
  useRouter,
} from "@tanstack/react-router"
import type { ErrorComponentProps } from "@tanstack/react-router"
import { CompassIcon, RotateCwIcon, TriangleAlertIcon } from "lucide-react"

import { BrandMark } from "@/components/brand"
import { registerServiceWorker } from "@/components/install-app"
import { Button } from "@/components/ui/button"
import { DirectionProvider } from "@/components/ui/direction"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { LocaleProvider, getLocale, useT } from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import { getSession } from "@/lib/session"
import { themeScript, useTheme } from "@/lib/theme"

import appCss from "../styles.css?url"

export const Route = createRootRoute({
  beforeLoad: async () => {
    const [locale, session] = await Promise.all([getLocale(), getSession()])
    return { locale, user: session?.user ?? null }
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      {
        name: "theme-color",
        content: "#f8fbfa",
        media: "(prefers-color-scheme: light)",
      },
      {
        name: "theme-color",
        content: "#0e1618",
        media: "(prefers-color-scheme: dark)",
      },
      { name: "apple-mobile-web-app-title", content: "جمعيتي" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      {
        name: "description",
        content: "جمعيتي · سجّل حصتك في الجمعية وتابع أقساطك وموعد استلامك.",
      },
      { property: "og:site_name", content: "جمعيتي" },
      { property: "og:locale", content: "ar_SA" },
      { title: "جمعيتي" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.json" },
      { rel: "icon", href: "/logo.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
      {
        rel: "apple-touch-icon",
        href: "/apple-touch-icon.png",
        sizes: "180x180",
      },
    ],
  }),
  errorComponent: RootError,
  notFoundComponent: NotFound,
  shellComponent: RootDocument,
})

function RootDocument({ children }: { children: React.ReactNode }) {
  const { locale } = Route.useRouteContext()
  useEffect(registerServiceWorker, [])
  const dir = locale === "ar" ? "rtl" : "ltr"
  return (
    // The theme script sets the `dark` class before hydration.
    <html lang={locale} dir={dir} suppressHydrationWarning>
      <head>
        <ScriptOnce>{themeScript}</ScriptOnce>
        <HeadContent />
      </head>
      <body className="min-h-svh antialiased">
        <LocaleProvider value={locale}>
          <DirectionProvider dir={dir}>
            <TooltipProvider>
              {children}
              <ThemedToaster />
            </TooltipProvider>
          </DirectionProvider>
        </LocaleProvider>
        <Scripts />
      </body>
    </html>
  )
}

function ThemedToaster() {
  const theme = useTheme()
  return <Toaster position="top-center" richColors theme={theme} />
}

/** Centered full-page message used by the 404 and error screens. */
function StatusPage({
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
  const t = useT()
  return (
    <main className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center gap-6 p-6">
      <Link to="/" className="flex items-center gap-2 font-semibold">
        <BrandMark className="size-7" />
        {t("app.name")}
      </Link>
      <Empty className="w-full rounded-2xl border bg-card">
        <EmptyHeader>
          <EmptyMedia variant="icon">{icon}</EmptyMedia>
          <EmptyTitle className="text-lg">{title}</EmptyTitle>
          <EmptyDescription>{description}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>{children}</EmptyContent>
      </Empty>
    </main>
  )
}

function NotFound() {
  const t = useT()
  return (
    <StatusPage
      icon={<CompassIcon />}
      title={t("page.notFound.title")}
      description={t("page.notFound.description")}
    >
      <Button className="h-11 px-5" asChild>
        <Link to="/">{t("page.home")}</Link>
      </Button>
    </StatusPage>
  )
}

function RootError({ error, reset }: ErrorComponentProps) {
  const t = useT()
  const router = useRouter()
  return (
    <StatusPage
      icon={<TriangleAlertIcon />}
      title={t("page.error.title")}
      description={errorMessage(t, error)}
    >
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          className="h-11 px-5"
          onClick={async () => {
            reset()
            await router.invalidate()
          }}
        >
          <RotateCwIcon />
          {t("page.error.retry")}
        </Button>
        <Button variant="outline" className="h-11 px-5" asChild>
          <Link to="/">{t("page.home")}</Link>
        </Button>
      </div>
    </StatusPage>
  )
}

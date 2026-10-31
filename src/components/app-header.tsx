import { Link, useRouter } from "@tanstack/react-router"
import type { LinkProps } from "@tanstack/react-router"
import {
  LanguagesIcon,
  LogOutIcon,
  MoonIcon,
  SunIcon,
  UserRoundIcon,
} from "lucide-react"
import { cn } from "cn"

import { BrandMark } from "@/components/brand"
import { InstallBanner } from "@/components/install-app"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { setLocale, useLocale, useT } from "@/i18n"
import { authClient } from "@/lib/auth-client"
import type { SessionUser } from "@/lib/session"
import { setTheme, useTheme } from "@/lib/theme"

export function LanguageSwitch({ className }: { className?: string }) {
  const t = useT()
  const locale = useLocale()
  const router = useRouter()
  return (
    <Button
      variant="ghost"
      className={cn("h-10 gap-1.5 px-3", className)}
      onClick={async () => {
        await setLocale({ data: locale === "ar" ? "en" : "ar" })
        await router.invalidate()
      }}
    >
      <LanguagesIcon />
      {t("lang.switch")}
    </Button>
  )
}

export function ThemeToggle({ className }: { className?: string }) {
  const t = useT()
  const theme = useTheme()
  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn("size-10", className)}
      aria-label={t(theme === "dark" ? "theme.light" : "theme.dark")}
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
    >
      {theme === "dark" ? <SunIcon /> : <MoonIcon />}
    </Button>
  )
}

export interface NavItem {
  to: LinkProps["to"]
  label: string
  icon: React.ComponentType<{ className?: string }>
  /** Count shown as a badge (hidden when 0). */
  badge?: number
  exact?: boolean
}

/**
 * Signed-in layout: top bar (brand, desktop nav, theme, language, account
 * menu) plus a bottom tab bar on phones, where thumbs reach.
 */
export function AppShell({
  user,
  nav,
  accountLink,
  children,
}: {
  user: SessionUser
  nav: NavItem[]
  accountLink?: React.ReactNode
  children: React.ReactNode
}) {
  const t = useT()
  return (
    <div className="flex min-h-svh flex-col">
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur-md supports-backdrop-filter:bg-background/70">
        <div className="mx-auto flex h-15 max-w-5xl items-center gap-1 px-3 sm:px-4">
          <Link
            to="/"
            className="me-3 flex items-center gap-2 rounded-lg font-bold"
          >
            <BrandMark className="size-8" />
            <span className="text-lg">{t("app.name")}</span>
          </Link>
          <nav className="hidden flex-1 items-center gap-1 md:flex">
            {nav.map((item) => (
              <Link
                key={String(item.to)}
                to={item.to}
                activeOptions={{ exact: item.exact }}
                className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground data-[status=active]:bg-secondary data-[status=active]:text-secondary-foreground"
              >
                <item.icon className="size-4" />
                {item.label}
                {!!item.badge && (
                  <Badge className="tabular-nums">{item.badge}</Badge>
                )}
              </Link>
            ))}
          </nav>
          <div className="ms-auto flex items-center gap-0.5">
            <ThemeToggle />
            <LanguageSwitch className="hidden sm:inline-flex" />
            <AccountMenu user={user} accountLink={accountLink} />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-5 pb-28 md:pb-12">
        <InstallBanner />
        {children}
      </main>
      <BottomNav nav={nav} />
    </div>
  )
}

function BottomNav({ nav }: { nav: NavItem[] }) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/90 pb-safe backdrop-blur-md supports-backdrop-filter:bg-background/75 md:hidden">
      <div
        className="mx-auto grid max-w-md"
        style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}
      >
        {nav.map((item) => (
          <Link
            key={String(item.to)}
            to={item.to}
            activeOptions={{ exact: item.exact }}
            className="group flex h-16 flex-col items-center justify-center gap-1 text-[0.7rem] font-medium text-muted-foreground data-[status=active]:text-primary"
          >
            <span className="relative flex h-7 w-12 items-center justify-center rounded-full transition-colors group-data-[status=active]:bg-secondary">
              <item.icon className="size-5" />
              {!!item.badge && (
                <span className="absolute -end-0.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[0.65rem] leading-none font-semibold text-white tabular-nums">
                  {item.badge}
                </span>
              )}
            </span>
            <span className="truncate">{item.label}</span>
          </Link>
        ))}
      </div>
    </nav>
  )
}

function AccountMenu({
  user,
  accountLink,
}: {
  user: SessionUser
  accountLink?: React.ReactNode
}) {
  const t = useT()
  const locale = useLocale()
  const router = useRouter()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-10"
          aria-label={t("nav.account")}
        >
          <span className="flex size-8 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground">
            {user.name.trim().charAt(0) || <UserRoundIcon className="size-4" />}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuLabel className="flex flex-col gap-0.5 py-2">
          <span className="text-sm font-semibold text-foreground">
            {user.name}
          </span>
          {user.username && (
            <span
              dir="ltr"
              className="text-end text-xs text-muted-foreground tabular-nums"
            >
              {user.username}
            </span>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {accountLink}
          <DropdownMenuItem
            className="sm:hidden"
            onSelect={async () => {
              await setLocale({ data: locale === "ar" ? "en" : "ar" })
              await router.invalidate()
            }}
          >
            <LanguagesIcon />
            {t("lang.switch")}
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={async () => {
              await authClient.signOut()
              await router.invalidate()
              await router.navigate({ to: "/login" })
            }}
          >
            <LogOutIcon />
            {t("nav.signOut")}
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

import { Link, Outlet, createFileRoute, redirect } from "@tanstack/react-router"
import {
  LayoutGridIcon,
  ShieldCheckIcon,
  UserRoundIcon,
  WalletIcon,
} from "lucide-react"

import { AppShell } from "@/components/app-header"
import type { NavItem } from "@/components/app-header"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { useT } from "@/i18n"

/** Any signed-in user; the manager may also hold shares as a member. */
export const Route = createFileRoute("/me")({
  beforeLoad: ({ context, location }) => {
    // Back to the requested page after signing in (e.g. a link in a notification).
    if (!context.user) {
      throw redirect({ to: "/login", search: { redirect: location.href } })
    }
    return { user: context.user }
  },
  component: MemberLayout,
})

function MemberLayout() {
  const t = useT()
  const { user } = Route.useRouteContext()
  const nav: NavItem[] = [
    {
      to: "/me",
      label: t("member.nav.circles"),
      icon: WalletIcon,
      exact: true,
    },
    { to: "/me/account", label: t("member.nav.account"), icon: UserRoundIcon },
  ]
  if (user.role === "admin") {
    nav.unshift({
      to: "/manager",
      label: t("member.nav.manager"),
      icon: LayoutGridIcon,
    })
  }
  return (
    <AppShell
      user={user}
      nav={nav}
      accountLink={
        user.role === "admin" ? (
          <DropdownMenuItem asChild>
            <Link to="/manager">
              <ShieldCheckIcon />
              {t("member.nav.manager")}
            </Link>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem asChild>
            <Link to="/me/account">
              <UserRoundIcon />
              {t("member.nav.account")}
            </Link>
          </DropdownMenuItem>
        )
      }
    >
      <div className="mx-auto max-w-2xl">
        <Outlet />
      </div>
    </AppShell>
  )
}

import { Link, Outlet, createFileRoute, redirect } from "@tanstack/react-router"
import {
  LayoutGridIcon,
  ReceiptIcon,
  UserRoundIcon,
  UsersIcon,
  WalletIcon,
} from "lucide-react"

import { AppShell } from "@/components/app-header"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { useT } from "@/i18n"
import { countPendingPayments } from "@/server/manager/payments"

export const Route = createFileRoute("/manager")({
  beforeLoad: ({ context, location }) => {
    // Back to the requested page after signing in (e.g. a link in a notification).
    if (!context.user) {
      throw redirect({ to: "/login", search: { redirect: location.href } })
    }
    if (context.user.role !== "admin") throw redirect({ to: "/me" })
    return { user: context.user }
  },
  loader: () => countPendingPayments(),
  component: ManagerLayout,
})

function ManagerLayout() {
  const t = useT()
  const pending = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  return (
    <AppShell
      user={user}
      nav={[
        {
          to: "/manager",
          label: t("manager.nav.circles"),
          icon: LayoutGridIcon,
          exact: true,
        },
        {
          to: "/manager/payments",
          label: t("manager.nav.payments"),
          icon: ReceiptIcon,
          badge: pending,
        },
        {
          to: "/manager/members",
          label: t("manager.nav.members"),
          icon: UsersIcon,
        },
        { to: "/me", label: t("manager.nav.myShares"), icon: WalletIcon },
      ]}
      accountLink={
        <DropdownMenuItem asChild>
          <Link to="/me/account">
            <UserRoundIcon />
            {t("member.nav.account")}
          </Link>
        </DropdownMenuItem>
      }
    >
      <Outlet />
    </AppShell>
  )
}

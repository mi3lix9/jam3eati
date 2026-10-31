import { CircleCheckIcon, CircleXIcon, HourglassIcon } from "lucide-react"
import { cn } from "cn"

import { Badge } from "@/components/ui/badge"
import type { MembershipStatus } from "@/db/schema"
import { useT } from "@/i18n"

export const membershipStatusClass: Record<MembershipStatus, string> = {
  pending: "bg-warning/15 text-amber-800 dark:text-warning",
  approved: "bg-success/15 text-emerald-800 dark:text-success",
  rejected: "bg-destructive/10 text-destructive",
}

export const membershipStatusIcon: Record<
  MembershipStatus,
  typeof HourglassIcon
> = {
  pending: HourglassIcon,
  approved: CircleCheckIcon,
  rejected: CircleXIcon,
}

/** Registration state chip: awaiting approval / approved / rejected. */
export function MembershipStatusBadge({
  status,
  className,
}: {
  status: MembershipStatus
  className?: string
}) {
  const t = useT()
  const Icon = membershipStatusIcon[status]
  return (
    <Badge
      className={cn(
        "h-6 gap-1 px-2.5",
        membershipStatusClass[status],
        className
      )}
    >
      <Icon data-icon="inline-start" />
      {t(`membership.${status}`)}
    </Badge>
  )
}

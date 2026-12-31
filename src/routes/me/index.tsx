import { Link, createFileRoute } from "@tanstack/react-router"
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PencilIcon,
  WalletIcon,
} from "lucide-react"
import { cn } from "cn"

import { MembershipStatusBadge } from "@/components/membership-status"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { useCount, useFormatMoney, useLocale, useT } from "@/i18n"
import type { MemberCircle } from "@/server/member/circles"
import { getMyCircles } from "@/server/member/circles"

import { PayoutList, RegistrationStatusPanel } from "./-components/member-ui"
import { FinishedCircles, RunningCircle } from "./-components/month-wheel"

export const Route = createFileRoute("/me/")({
  loader: () => getMyCircles(),
  head: () => ({ meta: [{ title: "جمعياتي · جمعيتي" }] }),
  component: MemberHome,
  pendingComponent: MemberHomeSkeleton,
})

function isRunning(c: MemberCircle): boolean {
  return c.membershipStatus === "approved" && c.circleStatus !== "draft"
}

/** Finished with nothing left to pay or receive. */
function isSettled(c: MemberCircle): boolean {
  return (
    isRunning(c) &&
    c.circleStatus === "completed" &&
    c.months.every((m) => m.state === "paid" || m.state === "deducted") &&
    c.payouts.every((p) => p.sentAt !== null)
  )
}

function MemberHome() {
  const t = useT()
  const circles = Route.useLoaderData()
  const open = circles.filter((c) => !isSettled(c))
  return (
    <div className="flex flex-col gap-5">
      <h1 className="sr-only">{t("member.title")}</h1>
      {circles.length === 0 ? (
        <Empty className="rounded-2xl border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <WalletIcon />
            </EmptyMedia>
            <EmptyTitle>{t("member.empty.title")}</EmptyTitle>
            <EmptyDescription>{t("member.empty.description")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="flex flex-col gap-10">
          {open.map((c) =>
            isRunning(c) ? (
              <RunningCircle key={c.membershipId} circle={c} />
            ) : (
              <CircleCard key={c.membershipId} circle={c} />
            )
          )}
          <FinishedCircles circles={circles.filter(isSettled)} />
        </div>
      )}
    </div>
  )
}

function MemberHomeSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-72 rounded-2xl" />
      <Skeleton className="h-56 rounded-2xl" />
    </div>
  )
}

/** A registration: awaiting approval, approved but not started, or rejected. */
function CircleCard({ circle }: { circle: MemberCircle }) {
  const t = useT()
  const locale = useLocale()
  const count = useCount()
  const formatMoney = useFormatMoney()
  const DetailsIcon = locale === "ar" ? ChevronLeftIcon : ChevronRightIcon
  const rejected = circle.membershipStatus === "rejected"

  return (
    <Card className={cn("gap-4 rounded-2xl", rejected && "opacity-90")}>
      <CardHeader className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <CardTitle className="text-lg font-bold">
            {circle.circleName}
          </CardTitle>
          <span className="text-sm text-muted-foreground">
            {t("member.circle.summary", {
              amount: formatMoney(circle.baseAmount),
              months: count("month", circle.durationMonths),
            })}
          </span>
        </div>
        <MembershipStatusBadge status={circle.membershipStatus} />
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <RegistrationStatusPanel circle={circle} />

        {!rejected && (
          <>
            <dl className="grid grid-cols-2 gap-2.5">
              <Stat
                label={t("member.circle.shareCount")}
                value={count("slot", circle.shareCount)}
              />
              <Stat
                label={t("member.circle.monthlyDue")}
                value={formatMoney(circle.monthlyDue)}
              />
            </dl>

            {circle.payouts.length > 0 && (
              <section className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold text-muted-foreground">
                  {t("member.circle.requestedSlots")}
                </h3>
                <PayoutList circle={circle} />
              </section>
            )}
          </>
        )}
      </CardContent>
      <CardFooter className="flex-col gap-2 border-t pt-4 pb-4">
        {circle.circleStatus === "draft" && circle.registrationOpen && (
          <Button
            variant={rejected ? "default" : "outline"}
            className="h-11 w-full"
            asChild
          >
            <Link
              to="/me/circles/$membershipId/edit"
              params={{ membershipId: circle.membershipId }}
            >
              <PencilIcon />
              {t(rejected ? "member.reapply.button" : "member.edit.button")}
            </Link>
          </Button>
        )}
        <Button variant="ghost" className="h-11 w-full" asChild>
          <Link
            to="/me/circles/$membershipId"
            params={{ membershipId: circle.membershipId }}
          >
            {t("member.circle.details")}
            <DetailsIcon />
          </Link>
        </Button>
      </CardFooter>
    </Card>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl bg-muted/50 p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-bold tabular-nums">{value}</dd>
    </div>
  )
}

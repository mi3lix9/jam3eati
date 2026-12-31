import { cn } from "cn"
import { CheckIcon } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useFormatMoney, useT } from "@/i18n"
import { calendarMonth } from "@/server/domain"
import type { MonthState } from "@/server/domain"
import type { CircleDetail } from "@/server/manager/circles"

import { MonthStateBadge, useFormatShortMonth } from "./shared"

export function BoardTab({ detail }: { detail: CircleDetail }) {
  const t = useT()
  const formatMoney = useFormatMoney()
  const formatShortMonth = useFormatShortMonth()
  const { circle, currentMonth, members, shares, totalShares } = detail
  const months = Array.from({ length: circle.durationMonths }, (_, i) => i + 1)
  const inRange =
    circle.status !== "draft" &&
    currentMonth >= 1 &&
    currentMonth <= circle.durationMonths
  // Contributions kept back from payouts never arrive as transfers.
  const expected = months.map(
    (m) =>
      totalShares * circle.baseAmount -
      members.reduce((sum, member) => sum + member.deducted[m - 1], 0)
  )
  const collected = months.map((m) =>
    members.reduce((sum, member) => sum + member.paid[m - 1], 0)
  )
  const inState = (...states: MonthState[]) =>
    inRange
      ? members.filter((m) => states.includes(m.states[currentMonth - 1]))
      : []
  const owing = inState("due", "overdue")
  const turns = inState("deducted")

  if (members.length === 0) {
    return (
      <Alert>
        <AlertDescription>{t("manager.board.empty")}</AlertDescription>
      </Alert>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {circle.status === "draft" && (
        <Alert>
          <AlertDescription>{t("manager.board.notStarted")}</AlertDescription>
        </Alert>
      )}
      {inRange && (
        <Card size="sm">
          <CardHeader>
            <CardTitle>
              {owing.length === 0 ? (
                <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                  <CheckIcon className="size-4" />
                  {t(
                    turns.length > 0
                      ? "manager.board.allSettled"
                      : "manager.board.allPaid"
                  )}
                </span>
              ) : (
                t("manager.board.owingTitle")
              )}
            </CardTitle>
          </CardHeader>
          {owing.length > 0 && (
            <CardContent className="flex flex-wrap gap-2">
              {owing.map((m) => {
                const overdue = m.states.filter((s) => s === "overdue").length
                return (
                  <div
                    key={m.membershipId}
                    className="flex items-center gap-2 rounded-lg border bg-destructive/5 px-2.5 py-1.5 text-sm"
                  >
                    <span className="font-medium">{m.name}</span>
                    <span className="text-muted-foreground tabular-nums">
                      {formatMoney(m.monthlyDue)}
                    </span>
                    {overdue > 0 && (
                      <span className="text-xs text-destructive">
                        {t("manager.board.overdueMonths", { count: overdue })}
                      </span>
                    )}
                  </div>
                )
              })}
            </CardContent>
          )}
        </Card>
      )}

      {turns.length > 0 && (
        <Card size="sm">
          <CardHeader>
            <CardTitle>{t("manager.board.turnTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {turns.map((m) => (
              <div
                key={m.membershipId}
                className="flex items-center gap-2 rounded-lg border bg-primary/5 px-2.5 py-1.5 text-sm"
              >
                <span className="font-medium">{m.name}</span>
                <span className="text-muted-foreground tabular-nums">
                  {t("manager.turn.receives", {
                    amount: formatMoney(
                      shares
                        .filter(
                          (s) =>
                            s.membershipId === m.membershipId &&
                            s.payoutMonth === currentMonth
                        )
                        .reduce(
                          (sum, s) => sum + (s.payout?.amount ?? s.netAmount),
                          0
                        )
                    ),
                  })}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="sticky start-0 z-10 min-w-32 bg-card">
                {t("manager.board.member")}
              </TableHead>
              {months.map((m) => (
                <TableHead
                  key={m}
                  className={cn(
                    "text-center",
                    inRange &&
                      m === currentMonth &&
                      "bg-primary/5 text-foreground"
                  )}
                >
                  {formatShortMonth(calendarMonth(circle.startMonth, m))}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((member) => {
              const behind =
                inRange &&
                member.states
                  .slice(0, currentMonth)
                  .some((s) => s === "overdue" || s === "due")
              return (
                <TableRow
                  key={member.membershipId}
                  className={cn(behind && "bg-destructive/5")}
                >
                  <TableCell
                    className={cn(
                      "sticky start-0 z-10 bg-card font-medium",
                      behind && "text-destructive"
                    )}
                  >
                    <div className="flex flex-col">
                      <span>{member.name}</span>
                      <span className="text-xs font-normal text-muted-foreground">
                        {member.shareCount} {t("common.shares")} ·{" "}
                        {formatMoney(member.monthlyDue)}
                      </span>
                    </div>
                  </TableCell>
                  {member.states.map((state, i) => (
                    <TableCell
                      key={i}
                      className={cn(
                        "text-center",
                        inRange && i + 1 === currentMonth && "bg-primary/5"
                      )}
                    >
                      <MonthStateBadge state={state} />
                    </TableCell>
                  ))}
                </TableRow>
              )
            })}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell className="sticky start-0 z-10 bg-muted">
                <div className="flex flex-col">
                  <span>{t("manager.board.collected")}</span>
                  <span className="text-xs font-normal text-muted-foreground">
                    {t("manager.board.expected")}
                  </span>
                </div>
              </TableCell>
              {collected.map((amount, i) => (
                <TableCell key={i} className="text-center tabular-nums">
                  <div className="flex flex-col">
                    <span
                      className={cn(
                        amount >= expected[i]
                          ? "text-emerald-700 dark:text-emerald-400"
                          : i + 1 < currentMonth && circle.status !== "draft"
                            ? "text-destructive"
                            : undefined
                      )}
                    >
                      {formatMoney(amount)}
                    </span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {formatMoney(expected[i])}
                    </span>
                  </div>
                </TableCell>
              ))}
            </TableRow>
          </TableFooter>
        </Table>
      </Card>
    </div>
  )
}

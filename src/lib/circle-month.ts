/** One month of a running circle: who pays, who receives, how much. Pure. */
import { circleOverview } from "@/lib/circle-overview"
import type { MemberStanding } from "@/lib/circle-overview"
import { recipientsOf } from "@/lib/recipients"
import type { Recipient } from "@/lib/recipients"
import type { CircleStage } from "@/server/domain"
import type { CircleDetail, CircleMember } from "@/server/manager/circles"

type MonthDetail = Pick<
  CircleDetail,
  "circle" | "currentMonth" | "members" | "shares"
>

export interface MonthMember {
  member: CircleMember
  standing: MemberStanding
  /**
   * late, due: what they owe (in the focus month, older months included).
   * review: what their submitted payment covers. Otherwise their installment.
   */
  amount: number
  /** Earliest late month, in the focus month only. */
  lateSince: number | null
}

export interface MonthReceiver extends Recipient {
  /** The money in hand covers it, counting earlier receivers first. */
  funded: boolean
}

export interface CircleMonth {
  month: number
  /**
   * focus: the month being collected (or the last one once the circle ran
   * out), shown with everything still open from before it.
   */
  phase: "past" | "focus" | "future"
  /** Approved members, those who need attention first. */
  members: MonthMember[]
  /** This month's receivers; in the focus month, unsent earlier ones first. */
  receivers: MonthReceiver[]
  /** Transferred by members for this month. */
  collected: number
  /** What members transfer when everyone paid: deductions never arrive. */
  expected: number
  /** Sum of the late and due amounts. */
  owed: number
  /** Money in hand now, for the whole circle. */
  balance: number
}

/** The month a circle opens on: the one being collected, within its months. */
export function focusMonth(
  detail: Pick<CircleDetail, "circle" | "currentMonth">
): number {
  return Math.min(
    Math.max(detail.currentMonth, 1),
    detail.circle.durationMonths
  )
}

const ORDER: MemberStanding[] = [
  "late",
  "due",
  "review",
  "paid",
  "turn",
  "upcoming",
]

/** Unpaid through `upTo`, counting only approved payments. */
function unapproved(member: CircleMember, upTo: number): number {
  return member.states
    .slice(0, upTo)
    .reduce(
      (sum, state, i) =>
        state === "due" || state === "overdue"
          ? sum + Math.max(0, member.monthlyDue - member.paid[i])
          : sum,
      0
    )
}

/** How a member stands in one month on its own. */
function standingIn(member: CircleMember, month: number): MemberStanding {
  const i = month - 1
  const state = member.states[i]
  if (state === "paid") return "paid"
  if (state === "deducted") return "turn"
  if (state === "upcoming")
    return member.monthlyDue > 0 &&
      member.paid[i] + member.deducted[i] >= member.monthlyDue
      ? "turn"
      : "upcoming"
  if (member.projectedPaid[i] >= member.monthlyDue) return "review"
  return state === "overdue" ? "late" : "due"
}

export function circleMonth(detail: MonthDetail, month: number): CircleMonth {
  const { currentMonth, shares } = detail
  const phase =
    month === focusMonth(detail) && currentMonth >= 1
      ? "focus"
      : month < currentMonth
        ? "past"
        : "future"
  const overview = circleOverview(detail)
  const members =
    phase === "focus"
      ? overview.members.map((m): MonthMember => ({
          member: m.member,
          standing: m.standing,
          amount:
            m.standing === "late" || m.standing === "due"
              ? m.owed
              : m.standing === "review"
                ? unapproved(m.member, currentMonth)
                : m.member.monthlyDue,
          lateSince: m.lateSince,
        }))
      : detail.members
          .filter((m) => m.status === "approved")
          .map((member): MonthMember => {
            const standing = standingIn(member, month)
            const open =
              standing === "late" || standing === "due" || standing === "review"
            return {
              member,
              standing,
              amount: open
                ? member.monthlyDue - member.paid[month - 1]
                : member.monthlyDue,
              lateSince: null,
            }
          })
  const approved = members.map((m) => m.member)
  // Stable, so ties keep the server's name order.
  members.sort((a, b) => ORDER.indexOf(a.standing) - ORDER.indexOf(b.standing))

  const earlier =
    phase === "focus"
      ? Array.from({ length: month - 1 }, (_, i) =>
          recipientsOf(shares, i + 1).filter((r) => r.sentAt === null)
        ).flat()
      : []
  let left = overview.balance
  const receivers = [...earlier, ...recipientsOf(shares, month)].map((r) => {
    const funded = r.sentAt === null && r.amount <= left
    if (funded) left -= r.amount
    return { ...r, funded }
  })

  return {
    month,
    phase,
    members,
    receivers,
    collected: approved.reduce((sum, m) => sum + m.paid[month - 1], 0),
    expected: approved.reduce(
      (sum, m) => sum + m.monthlyDue - m.deducted[month - 1],
      0
    ),
    owed: members
      .filter((m) => m.standing === "late" || m.standing === "due")
      .reduce((sum, m) => sum + m.amount, 0),
    balance: overview.balance,
  }
}

/** A running circle's month in numbers, for the manager's home. */
export interface MonthSummary {
  stage: CircleStage
  collected: number
  expected: number
  owingMembers: number
  owed: number
  /** Receivers to transfer to now: everyone paid, or their month has passed. */
  toSend: { people: number; amount: number }
  daysLeft: number
}

export function monthSummary(
  detail: MonthDetail & Pick<CircleDetail, "stage" | "daysLeft">
): MonthSummary {
  const view = circleMonth(detail, focusMonth(detail))
  const unsent = view.receivers.filter(
    (r) =>
      r.sentAt === null &&
      (detail.stage === "paying" || r.month < detail.currentMonth)
  )
  return {
    stage: detail.stage,
    collected: view.collected,
    expected: view.expected,
    owingMembers: view.members.filter(
      (m) => m.standing === "late" || m.standing === "due"
    ).length,
    owed: view.owed,
    toSend: {
      people: unsent.length,
      amount: unsent.reduce((sum, r) => sum + r.amount, 0),
    },
    daysLeft: detail.daysLeft,
  }
}

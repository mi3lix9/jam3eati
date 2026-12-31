/** Numbers and lists behind the manager's circle overview. Pure. */
import type {
  CircleDetail,
  CircleMember,
  CircleShare,
} from "@/server/manager/circles"

/**
 * - late: owes a month whose window closed
 * - due: owes the month being collected
 * - review: a submitted payment covers everything owed; the manager must review
 * - turn: receives in the focus month, with that month's payment deducted
 *   from the payout; owes nothing
 * - paid: the focus month is paid and nothing older is owed
 * - upcoming: the first window has not opened yet
 */
export type MemberStanding =
  "late" | "due" | "review" | "turn" | "paid" | "upcoming"

export interface OverviewMember {
  member: CircleMember
  standing: MemberStanding
  /** Unpaid through the current month, net of payments waiting for review. */
  owed: number
  /** Earliest late month (1-based), null unless standing is "late". */
  lateSince: number | null
  /** What they get in the focus month, sent or not. */
  receives: number
  /** Payout months of this member's shares, in order, without repeats. */
  payoutMonths: number[]
}

export interface OverviewPayout {
  share: CircleShare
  amount: number
  /** 0..1 of `amount` covered by the money in hand; 1 when already sent. */
  funded: number
}

export interface CircleOverview {
  /** The month shown: currentMonth kept inside the circle's months. */
  month: number
  /** Approved payments minus payouts sent, for the whole circle. */
  balance: number
  /** Received for `month`. */
  collected: number
  /** Everything members owe through the current month. */
  owed: number
  /** Still to hand over in `month`. */
  toPayOut: number
  /** Who gets paid in `month`; sent ones first. */
  payouts: OverviewPayout[]
  /** How many of `payouts` are sent or fully covered. */
  payoutsCovered: number
  /** Approved members; unpaid first (late, then largest amount), ties as given. */
  members: OverviewMember[]
}

/** Members and money behind each color of the ring. */
export interface StandingTotal {
  standing: MemberStanding
  members: number
  /**
   * late, due: what they owe. review: what their submitted payments cover of
   * it. paid: received for the month. turn, upcoming: 0.
   */
  amount: number
}

const ORDER: Record<MemberStanding, number> = {
  late: 0,
  due: 1,
  review: 2,
  turn: 3,
  upcoming: 4,
  paid: 5,
}

export function circleOverview(
  detail: Pick<CircleDetail, "circle" | "currentMonth" | "members" | "shares">
): CircleOverview {
  const { circle, currentMonth, shares } = detail
  const month = Math.min(Math.max(currentMonth, 1), circle.durationMonths)
  const approved = detail.members.filter((m) => m.status === "approved")

  const members = approved.map((member): OverviewMember => {
    const unpaid = member.states.flatMap((state, i) =>
      state === "due" || state === "overdue"
        ? [
            {
              month: i + 1,
              late: state === "overdue",
              missing: Math.max(0, member.monthlyDue - member.projectedPaid[i]),
            },
          ]
        : []
    )
    const open = unpaid.filter((u) => u.missing > 0)
    const lateSince = open.find((u) => u.late)?.month ?? null
    const standing: MemberStanding =
      lateSince !== null
        ? "late"
        : open.length > 0
          ? "due"
          : unpaid.length > 0
            ? "review"
            : member.states[month - 1] === "deducted"
              ? "turn"
              : member.states[month - 1] === "paid"
                ? "paid"
                : "upcoming"
    return {
      member,
      standing,
      owed: open.reduce((sum, u) => sum + u.missing, 0),
      lateSince,
      receives: shares
        .filter(
          (s) =>
            s.membershipId === member.membershipId && s.payoutMonth === month
        )
        .reduce((sum, s) => sum + (s.payout?.amount ?? s.netAmount), 0),
      payoutMonths: [
        ...new Set(
          shares
            .filter((s) => s.membershipId === member.membershipId)
            .flatMap((s) => (s.payoutMonth === null ? [] : [s.payoutMonth]))
        ),
      ].sort((a, b) => a - b),
    }
  })
  // Ties keep the server's name order. Comparing names again here would differ
  // between the server's and the browser's collation and break hydration.
  members.sort(
    (a, b) => ORDER[a.standing] - ORDER[b.standing] || b.owed - a.owed
  )

  const received = detail.members.reduce(
    (sum, m) => sum + m.paid.reduce((n, amount) => n + amount, 0),
    0
  )
  const sent = shares.reduce((sum, s) => sum + (s.payout?.amount ?? 0), 0)
  const balance = received - sent

  let left = Math.max(0, balance)
  const payouts = shares
    .filter((s) => s.payoutMonth === month)
    .sort((a, b) => Number(!a.payout) - Number(!b.payout))
    .map((share): OverviewPayout => {
      if (share.payout) return { share, amount: share.payout.amount, funded: 1 }
      const amount = share.netAmount
      const covered = Math.min(amount, left)
      left -= covered
      return { share, amount, funded: amount > 0 ? covered / amount : 1 }
    })

  return {
    month,
    balance,
    collected: approved.reduce((sum, m) => sum + m.paid[month - 1], 0),
    owed: members.reduce((sum, m) => sum + m.owed, 0),
    toPayOut: payouts.reduce((n, p) => n + (p.share.payout ? 0 : p.amount), 0),
    payouts,
    payoutsCovered: payouts.filter((p) => p.funded === 1).length,
    members,
  }
}

/** One entry per standing present, in the order the key lists them. */
export function standingTotals(overview: CircleOverview): StandingTotal[] {
  return (
    ["paid", "turn", "due", "late", "review", "upcoming"] as const
  ).flatMap((standing) => {
    const group = overview.members.filter((m) => m.standing === standing)
    if (group.length === 0) return []
    const amount = group.reduce((sum, { member, owed }) => {
      if (standing === "paid") return sum + member.paid[overview.month - 1]
      if (standing === "upcoming" || standing === "turn") return sum
      if (standing !== "review") return sum + owed
      const unapproved = member.states.reduce(
        (n, state, i) =>
          state === "due" || state === "overdue"
            ? n + Math.max(0, member.monthlyDue - member.paid[i])
            : n,
        0
      )
      return sum + unapproved
    }, 0)
    return [{ standing, members: group.length, amount }]
  })
}

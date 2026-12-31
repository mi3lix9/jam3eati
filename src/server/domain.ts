/**
 * Pure circle rules. No DB access; server functions load rows and call these.
 *
 * Rules (agreed with the manager):
 * - One share ("slot") pays `baseAmount` every month and receives
 *   `baseAmount * durationMonths` once, in its payout month.
 * - Every month pays out exactly `slotsPerMonth` shares, so the pot never goes
 *   negative. Capacity = slotsPerMonth * durationMonths shares.
 * - A slot is held by a share of a pending OR approved membership (first come,
 *   first served). Rejecting a membership deletes its shares and frees them.
 * - A circle can only be activated when every slot is held by an approved
 *   membership (see assertScheduleComplete).
 * - In their payout month the receiver does not have to transfer their own
 *   contribution: whatever is unpaid is deducted from the payout and they get
 *   the difference. If they did transfer it, they get the full payout. Only
 *   that month is deducted, never overdue ones (see plannedDeductions).
 * - A payment covers whole months. It fills the earliest unpaid month first
 *   (overdue months included), then future months. No penalties.
 * - Each month is collected from the 27th of the month before through the 5th
 *   (January: 27 Dec – 5 Jan); the payout goes out once it closes. An unpaid
 *   month is "due" while its window is open and "overdue" after it closes.
 */

/** "deducted" = the member's turn: kept back from the payout, nothing to pay. */
export type MonthState = "paid" | "deducted" | "due" | "overdue" | "upcoming"

/**
 * `message` is the machine code so it survives server-function serialization;
 * the client renders it with t(`error.${message}`). `detail` is for logs.
 */
export class DomainError extends Error {
  constructor(
    public readonly code:
      | "invalid_input"
      | "invalid_amount"
      | "exceeds_remaining"
      | "unassigned_shares"
      | "slots_unfilled"
      | "month_full"
      | "slot_full"
      | "month_out_of_range"
      | "no_shares"
      | "too_many_slots"
      | "invalid_phone"
      | "invalid_iban"
      | "change_conflicts_shares"
      | "share_paid_out"
      | "month_passed",
    public readonly detail: string
  ) {
    super(code)
    this.name = "DomainError"
  }
}

const START_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/

/** Day of the month before a circle month when its collection opens. */
export const COLLECTION_OPENS_DAY = 27
/** Last day of a circle month's own calendar month to pay it on time. */
export const COLLECTION_CLOSES_DAY = 5

/** Saudi Arabia is UTC+3 all year; the server itself may run in UTC. */
const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000

export interface Collection {
  /**
   * Circle month whose collection is open, or else the last one that closed.
   * Moves to the next month on the 27th. 1-based; may be <1 before the first
   * window opens or >durationMonths after the last one.
   */
  month: number
  /** True from the 27th of the month before through the 5th. */
  open: boolean
}

/** Where collection stands at `date`, on the Riyadh calendar. */
export function collectionAt(startMonth: string, date: Date): Collection {
  const [year, month] = startMonth.split("-").map(Number)
  const riyadh = new Date(date.getTime() + RIYADH_OFFSET_MS)
  const day = riyadh.getUTCDate()
  const calendarIndex =
    (riyadh.getUTCFullYear() - year) * 12 +
    (riyadh.getUTCMonth() + 1 - month) +
    1
  return {
    month: day >= COLLECTION_OPENS_DAY ? calendarIndex + 1 : calendarIndex,
    open: day >= COLLECTION_OPENS_DAY || day <= COLLECTION_CLOSES_DAY,
  }
}

/** "YYYY-MM-DD" bounds of the collection window of calendar month "YYYY-MM". */
export function collectionWindow(yearMonth: string): {
  opens: string
  closes: string
} {
  const [year, month] = yearMonth.split("-").map(Number)
  const before = new Date(year, month - 2, 1)
  const pad = (n: number) => String(n).padStart(2, "0")
  return {
    opens: `${before.getFullYear()}-${pad(before.getMonth() + 1)}-${COLLECTION_OPENS_DAY}`,
    closes: `${yearMonth}-${pad(COLLECTION_CLOSES_DAY)}`,
  }
}

/** "YYYY-MM" for circle month `index` (1-based). */
export function calendarMonth(startMonth: string, index: number): string {
  const [year, month] = startMonth.split("-").map(Number)
  const d = new Date(year, month - 1 + index - 1, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}

export interface CircleCalculation {
  /** What one slot receives once: baseAmount * durationMonths. */
  payoutPerSlot: number
  /** slotsPerMonth * durationMonths */
  totalSlots: number
  /** Collected every month when full: baseAmount * totalSlots. */
  monthlyCollection: number
  /** Paid out every month: slotsPerMonth * payoutPerSlot (= monthlyCollection). */
  monthlyPayoutPot: number
  /** "YYYY-MM" of the last month. */
  endMonth: string
}

/** Live numbers for a circle's parameters. Throws DomainError("invalid_input"). */
export function circleCalculator(input: {
  baseAmount: number
  durationMonths: number
  slotsPerMonth: number
  startMonth: string
}): CircleCalculation {
  const { baseAmount, durationMonths, slotsPerMonth, startMonth } = input
  for (const [name, n] of [
    ["baseAmount", baseAmount],
    ["durationMonths", durationMonths],
    ["slotsPerMonth", slotsPerMonth],
  ] as const) {
    if (!Number.isSafeInteger(n) || n <= 0) {
      throw new DomainError(
        "invalid_input",
        `${name} must be a positive integer`
      )
    }
  }
  if (!START_MONTH_RE.test(startMonth)) {
    throw new DomainError("invalid_input", "startMonth must be YYYY-MM")
  }
  const payoutPerSlot = baseAmount * durationMonths
  const totalSlots = slotsPerMonth * durationMonths
  return {
    payoutPerSlot,
    totalSlots,
    monthlyCollection: baseAmount * totalSlots,
    monthlyPayoutPot: slotsPerMonth * payoutPerSlot,
    endMonth: calendarMonth(startMonth, durationMonths),
  }
}

export interface MonthAvailability {
  month: number
  /** "YYYY-MM" */
  calendarMonth: string
  taken: number
  free: number
}

/**
 * Per-month slot usage. `heldMonths` = payout month of every share of a
 * pending or approved membership (null = unassigned, holds nothing).
 */
export function slotAvailability(input: {
  startMonth: string
  durationMonths: number
  slotsPerMonth: number
  heldMonths: Array<number | null>
}): MonthAvailability[] {
  const counts = countByMonth(input.heldMonths, input.durationMonths)
  return counts.map((taken, i) => ({
    month: i + 1,
    calendarMonth: calendarMonth(input.startMonth, i + 1),
    taken,
    free: Math.max(0, input.slotsPerMonth - taken),
  }))
}

/**
 * Throws unless every requested month (repeats allowed = several slots in one
 * month) fits in the free slots. `heldMonths` as in slotAvailability.
 */
export function assertCanReserve(
  months: number[],
  heldMonths: Array<number | null>,
  durationMonths: number,
  slotsPerMonth: number
): void {
  if (months.length === 0)
    throw new DomainError("no_shares", "No slots requested")
  const counts = countByMonth(heldMonths, durationMonths)
  for (const month of months) {
    if (!Number.isInteger(month) || month < 1 || month > durationMonths) {
      throw new DomainError(
        "month_out_of_range",
        `Month ${month} is out of range`
      )
    }
    if (counts[month - 1] >= slotsPerMonth) {
      throw new DomainError("slot_full", `Month ${month} has no free slot`)
    }
    counts[month - 1]++
  }
}

/** Throws too_many_slots if `held + requested` exceeds a non-null `max`. */
export function assertWithinSlotLimit(
  requested: number,
  held: number,
  max: number | null
): void {
  if (max !== null && held + requested > max) {
    throw new DomainError(
      "too_many_slots",
      `${held} held + ${requested} requested exceeds ${max}`
    )
  }
}

/**
 * Throws if new circle parameters cannot hold the existing shares: an assigned
 * month beyond the new duration, or a month with more shares than the new
 * slotsPerMonth.
 */
export function assertCircleChangeFits(
  heldMonths: Array<number | null>,
  durationMonths: number,
  slotsPerMonth: number
): void {
  for (const m of heldMonths) {
    if (m !== null && m > durationMonths) {
      throw new DomainError(
        "change_conflicts_shares",
        `Month ${m} would no longer exist`
      )
    }
  }
  const counts = countByMonth(heldMonths, durationMonths)
  const over = counts.findIndex((c) => c > slotsPerMonth)
  if (over !== -1) {
    throw new DomainError(
      "change_conflicts_shares",
      `Month ${over + 1} holds ${counts[over]} shares, more than ${slotsPerMonth}`
    )
  }
}

/**
 * Throws unless the schedule is complete: every share assigned and every month
 * holding exactly slotsPerMonth shares. Required before activating a circle.
 * Pass the payout months of APPROVED memberships' shares only, so a pending
 * registration blocks activation until it is approved or rejected.
 */
export function assertScheduleComplete(
  payoutMonths: Array<number | null>,
  durationMonths: number,
  slotsPerMonth: number
): void {
  if (payoutMonths.length === 0) {
    throw new DomainError("no_shares", "Circle has no shares")
  }
  if (payoutMonths.some((m) => m === null)) {
    throw new DomainError(
      "unassigned_shares",
      "Some shares have no payout month"
    )
  }
  const counts = countByMonth(payoutMonths, durationMonths)
  const wrong = counts.findIndex((c) => c !== slotsPerMonth)
  if (wrong !== -1) {
    throw new DomainError(
      counts[wrong] > slotsPerMonth ? "month_full" : "slots_unfilled",
      `Month ${wrong + 1} has ${counts[wrong]} shares, expected ${slotsPerMonth}`
    )
  }
  if (payoutMonths.length !== slotsPerMonth * durationMonths) {
    throw new DomainError(
      "month_out_of_range",
      "Shares assigned outside the circle"
    )
  }
}

/**
 * Throws if assigning one more share to `month` would exceed slotsPerMonth.
 * `otherPayoutMonths` are the payout months of every other held share.
 */
export function assertCanAssign(
  month: number,
  otherPayoutMonths: Array<number | null>,
  durationMonths: number,
  slotsPerMonth: number
): void {
  if (!Number.isInteger(month) || month < 1 || month > durationMonths) {
    throw new DomainError(
      "month_out_of_range",
      `Month ${month} is out of range`
    )
  }
  const taken = otherPayoutMonths.filter((m) => m === month).length
  if (taken >= slotsPerMonth) {
    throw new DomainError(
      "month_full",
      `Month ${month} already has ${slotsPerMonth} shares`
    )
  }
}

/**
 * Throws unless two shares may trade payout months: both have one, they differ,
 * neither was paid out, and on an active circle neither month has passed.
 */
export function assertCanSwap(
  shares: [
    { payoutMonth: number | null; paidOut: boolean },
    { payoutMonth: number | null; paidOut: boolean },
  ],
  /** Circle month being collected on an active circle; null for a draft. */
  currentMonth: number | null
): void {
  const [a, b] = shares
  if (a.payoutMonth === null || b.payoutMonth === null)
    throw new DomainError("unassigned_shares", "A share has no payout month")
  if (a.payoutMonth === b.payoutMonth)
    throw new DomainError("invalid_input", "Both shares are in the same month")
  if (a.paidOut || b.paidOut)
    throw new DomainError("share_paid_out", "A share was already paid out")
  if (
    currentMonth !== null &&
    Math.min(a.payoutMonth, b.payoutMonth) < currentMonth
  )
    throw new DomainError("month_passed", "A past month cannot change")
}

/**
 * Saudi mobile number as typed -> canonical "05XXXXXXXX". Accepts 05XXXXXXXX,
 * 5XXXXXXXX, +9665XXXXXXXX, 009665XXXXXXXX, 9665XXXXXXXX, with spaces/dashes
 * and Arabic-Indic or Persian digits. Throws DomainError("invalid_phone").
 */
export function normalizeSaudiPhone(input: string): string {
  let digits = input
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s\-().]/g, "")
  if (digits.startsWith("+")) digits = digits.slice(1)
  if (!/^\d+$/.test(digits)) {
    throw new DomainError("invalid_phone", "Phone has non-digit characters")
  }
  if (digits.startsWith("00966")) digits = digits.slice(5)
  else if (digits.startsWith("966")) digits = digits.slice(3)
  else if (digits.startsWith("0")) digits = digits.slice(1)
  if (!/^5\d{8}$/.test(digits)) {
    throw new DomainError("invalid_phone", "Not a Saudi mobile number")
  }
  return `0${digits}`
}

/**
 * Saudi IBAN as typed -> canonical "SA" + 22 digits. Accepts spaces/dashes,
 * lowercase and Arabic-Indic or Persian digits; checks the mod-97 checksum.
 * Throws DomainError("invalid_iban").
 */
export function normalizeIban(input: string): string {
  const iban = input
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s-]/g, "")
    .toUpperCase()
  if (!/^SA\d{22}$/.test(iban)) {
    throw new DomainError("invalid_iban", "Not a Saudi IBAN (SA + 22 digits)")
  }
  const rearranged = iban.slice(4) + "2810" + iban.slice(2, 4) // S=28, A=10
  let rest = 0
  for (const ch of rearranged) rest = (rest * 10 + Number(ch)) % 97
  if (rest !== 1) throw new DomainError("invalid_iban", "IBAN checksum fails")
  return iban
}

/**
 * Turns a member's dated shares into `months` (one entry per wanted slot)
 * with the fewest changes: a share whose month is still wanted is kept, the
 * rest are dropped, and missing months are added.
 */
export function planSlotChanges(
  current: Array<{ id: string; payoutMonth: number }>,
  months: number[]
): { drop: string[]; add: number[] } {
  const wanted = new Map<number, number>()
  for (const m of months) wanted.set(m, (wanted.get(m) ?? 0) + 1)
  const drop: string[] = []
  for (const s of current) {
    const left = wanted.get(s.payoutMonth) ?? 0
    if (left > 0) wanted.set(s.payoutMonth, left - 1)
    else drop.push(s.id)
  }
  const add = [...wanted]
    .flatMap(([month, count]) => Array.from({ length: count }, () => month))
    .sort((a, b) => a - b)
  return { drop, add }
}

/** counts[i] = shares paying out in month i+1. */
export function countByMonth(
  payoutMonths: Array<number | null>,
  durationMonths: number
): number[] {
  const counts = Array.from({ length: durationMonths }, () => 0)
  for (const m of payoutMonths) {
    if (m !== null && m >= 1 && m <= durationMonths) counts[m - 1]++
  }
  return counts
}

/** Amounts already allocated per month (index 0 = month 1). */
export function paidByMonth(
  allocations: Array<{ month: number; amount: number }>,
  durationMonths: number
): number[] {
  const paid = Array.from({ length: durationMonths }, () => 0)
  for (const a of allocations) {
    if (a.month >= 1 && a.month <= durationMonths) paid[a.month - 1] += a.amount
  }
  return paid
}

/**
 * Splits an approved payment into whole-month allocations, earliest unpaid
 * month first. `monthlyDue` = shareCount * baseAmount.
 */
export function allocatePayment(input: {
  amount: number
  monthlyDue: number
  durationMonths: number
  existing: Array<{ month: number; amount: number }>
}): Array<{ month: number; amount: number }> {
  const { amount, monthlyDue, durationMonths, existing } = input
  if (monthlyDue <= 0) {
    throw new DomainError("no_shares", "Member has no shares in this circle")
  }
  if (!Number.isInteger(amount) || amount <= 0 || amount % monthlyDue !== 0) {
    throw new DomainError(
      "invalid_amount",
      `Amount must be a positive multiple of ${monthlyDue}`
    )
  }
  const paid = paidByMonth(existing, durationMonths)
  const result: Array<{ month: number; amount: number }> = []
  let left = amount
  for (let i = 0; i < durationMonths && left > 0; i++) {
    const missing = monthlyDue - paid[i]
    if (missing <= 0) continue
    const take = Math.min(missing, left)
    result.push({ month: i + 1, amount: take })
    left -= take
  }
  if (left > 0) {
    throw new DomainError(
      "exceeds_remaining",
      "Amount is more than the member still owes for this circle"
    )
  }
  return result
}

/**
 * Approved allocations plus a dry run of submitted, not yet reviewed payments
 * on top (in order). A pending amount that cannot be allocated is ignored.
 */
export function withPendingPayments(input: {
  allocations: Array<{ month: number; amount: number }>
  pendingAmounts: number[]
  monthlyDue: number
  durationMonths: number
}): Array<{ month: number; amount: number }> {
  const { monthlyDue, durationMonths } = input
  const projected = input.allocations.map((a) => ({ ...a }))
  for (const amount of input.pendingAmounts) {
    try {
      projected.push(
        ...allocatePayment({
          amount,
          monthlyDue,
          durationMonths,
          existing: projected,
        })
      )
    } catch {
      // Unallocatable amount: the manager rejects it on review.
    }
  }
  return projected
}

/** Riyadh calendar day "YYYY-MM-DD" at `date`. */
export function riyadhDay(date: Date): string {
  return new Date(date.getTime() + RIYADH_OFFSET_MS).toISOString().slice(0, 10)
}

/** Whole days from `now`'s Riyadh day until `isoDay` (0 = today, <0 = past). */
export function daysUntil(isoDay: string, now: Date): number {
  return Math.round(
    (Date.parse(isoDay) - Date.parse(riyadhDay(now))) / 86_400_000
  )
}

/** The parts of a share that decide deductions. */
export interface TurnShare {
  id: string
  payoutMonth: number | null
  createdAt: Date
  payout: { deducted: number } | null
}

/** Amounts already kept back from sent payouts; they settle their month. */
export function recordedDeductions(
  shares: TurnShare[]
): Array<{ month: number; amount: number }> {
  return shares.flatMap((s) =>
    s.payoutMonth !== null && s.payout && s.payout.deducted > 0
      ? [{ month: s.payoutMonth, amount: s.payout.deducted }]
      : []
  )
}

/**
 * What will be kept back from one membership's unsent payouts: the unpaid part
 * of the contribution for each payout month, taken once from the first unsent
 * share of that month. `allocations` = approved payments only.
 *
 * A payout too small to cover it (more shares than months) is not deducted
 * from at all, so a month is always settled whole; the member pays as usual.
 */
export function plannedDeductions(input: {
  baseAmount: number
  durationMonths: number
  allocations: Array<{ month: number; amount: number }>
  shares: TurnShare[]
}): Array<{ shareId: string; month: number; amount: number }> {
  const { baseAmount, durationMonths, shares } = input
  const monthlyDue = shares.length * baseAmount
  const settled = paidByMonth(
    [...input.allocations, ...recordedDeductions(shares)],
    durationMonths
  )
  const planned = new Map<
    number,
    { shareId: string; month: number; amount: number }
  >()
  const ordered = [...shares].sort(
    (a, b) =>
      a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1)
  )
  for (const s of ordered) {
    const month = s.payoutMonth
    if (month === null || month < 1 || month > durationMonths) continue
    if (s.payout || planned.has(month)) continue
    const amount = monthlyDue - settled[month - 1]
    if (amount <= 0 || amount > baseAmount * durationMonths) continue
    planned.set(month, { shareId: s.id, month, amount })
  }
  return [...planned.values()]
}

/**
 * What the manager has to do now in an active circle:
 * - collecting: someone still owes this month's contribution
 * - paying:     everyone settled it (receivers don't owe it, theirs is
 *               deducted), so what is left is sending the payouts
 * - complete:   those are sent too, until the next month's collection opens
 */
export type CircleStage = "collecting" | "paying" | "complete"

/**
 * `states` = the current month's state of each approved member; `sent` =
 * whether each payout of the current month was sent. Empty when the circle is
 * outside its months.
 */
export function circleStage(
  states: MonthState[],
  sent: boolean[]
): CircleStage {
  if (sent.length === 0) return "collecting"
  if (states.some((s) => s !== "paid" && s !== "deducted")) return "collecting"
  return sent.every(Boolean) ? "complete" : "paying"
}

/**
 * State of each month for one membership (index 0 = month 1). `deductions` =
 * recorded and planned ones.
 */
export function monthStates(input: {
  monthlyDue: number
  durationMonths: number
  collection: Collection
  allocations: Array<{ month: number; amount: number }>
  deductions?: Array<{ month: number; amount: number }>
}): MonthState[] {
  const { collection } = input
  const paid = paidByMonth(input.allocations, input.durationMonths)
  const deducted = paidByMonth(input.deductions ?? [], input.durationMonths)
  return paid.map((p, i) => {
    const month = i + 1
    if (p >= input.monthlyDue) return "paid"
    if (month <= collection.month && p + deducted[i] >= input.monthlyDue)
      return "deducted"
    if (month < collection.month) return "overdue"
    if (month === collection.month) return collection.open ? "due" : "overdue"
    return "upcoming"
  })
}

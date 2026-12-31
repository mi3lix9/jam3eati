/**
 * Notification texts (Arabic and English). Plain text only: Telegram and
 * WhatsApp get the same string, so no Markdown/HTML. Pure; the dispatcher
 * loads the data and picks the locale.
 */
import type { NotificationLocale } from "@/db/schema"
import { bankLabel } from "@/lib/saudi-banks"
import type { BankAccount } from "@/lib/saudi-banks"
import { COLLECTION_CLOSES_DAY } from "@/server/domain"
import type { NotificationEventType } from "./events"

export interface MessageData {
  circleName: string
  memberName: string
  /** Member's phone (their username), when it is one. */
  memberPhone: string | null
  /** SAR: the payment/payout amount, or what is still due for reminders. */
  amount: number | null
  /** SAR kept back from the payout for the member's own contribution. */
  deducted: number | null
  /** Calendar months ("YYYY-MM") an approved payment covers. */
  months: string[]
  /** Whole months a submitted payment covers, when its amount divides evenly. */
  monthsCount: number | null
  /** Calendar month ("YYYY-MM") a reminder or payout is about. */
  month: string | null
  /** Circle month number (1-based) a reminder is about. */
  monthIndex: number | null
  /** Manager's account members transfer to (payment reminders), when set. */
  payTo: BankAccount | null
  /** Review note (rejections). */
  note: string | null
  /** Page in the web app, or null when BETTER_AUTH_URL is not set. */
  link: string | null
}

function sar(locale: NotificationLocale, n: number | null): string {
  const value = new Intl.NumberFormat("en-US").format(n ?? 0)
  return locale === "ar" ? `${value} ر.س` : `SAR ${value}`
}

/** Bank name (when known) and IBAN to transfer to. */
function payToLines(
  locale: NotificationLocale,
  account: BankAccount | null
): string[] {
  if (!account) return []
  const bank = bankLabel(account, locale)
  const lines = bank
    ? [locale === "ar" ? `البنك: ${bank}` : `Bank: ${bank}`]
    : []
  lines.push(
    locale === "ar"
      ? `رقم حساب الآيبان: ${account.iban}`
      : `IBAN: ${account.iban}`
  )
  return lines
}

function withLink(
  locale: NotificationLocale,
  lines: Array<string | null>,
  link: string | null,
  linkLabel: { ar: string; en: string }
): string {
  const body = lines.filter((l): l is string => l !== null)
  if (link) body.push(`${linkLabel[locale]}: ${link}`)
  return body.join("\n")
}

const OPEN = { ar: "فتح التطبيق", en: "Open the app" }
const REVIEW = { ar: "للمراجعة", en: "Review" }

type Renderer = (locale: NotificationLocale, d: MessageData) => string

const renderers: Record<NotificationEventType, Renderer> = {
  registration_submitted: (l, d) =>
    withLink(
      l,
      [
        l === "ar"
          ? `طلب تسجيل جديد في «${d.circleName}»`
          : `New registration in "${d.circleName}"`,
        d.memberPhone ? `${d.memberName} (${d.memberPhone})` : d.memberName,
      ],
      d.link,
      REVIEW
    ),
  registration_approved: (l, d) =>
    withLink(
      l,
      [
        l === "ar"
          ? `تمت الموافقة على تسجيلك في «${d.circleName}» ✅`
          : `Your registration in "${d.circleName}" was approved ✅`,
      ],
      d.link,
      OPEN
    ),
  registration_rejected: (l, d) =>
    withLink(
      l,
      [
        l === "ar"
          ? `تم رفض طلب تسجيلك في «${d.circleName}».`
          : `Your registration in "${d.circleName}" was declined.`,
        d.note ? (l === "ar" ? `السبب: ${d.note}` : `Reason: ${d.note}`) : null,
      ],
      d.link,
      OPEN
    ),
  payment_submitted: (l, d) =>
    withLink(
      l,
      [
        l === "ar"
          ? `دفعة جديدة بانتظار المراجعة في «${d.circleName}»`
          : `New payment to review in "${d.circleName}"`,
        l === "ar"
          ? `${d.memberName}: ${sar(l, d.amount)}${d.monthsCount ? ` (${d.monthsCount} شهر)` : ""}`
          : `${d.memberName}: ${sar(l, d.amount)}${d.monthsCount ? ` (${d.monthsCount} month${d.monthsCount === 1 ? "" : "s"})` : ""}`,
      ],
      d.link,
      REVIEW
    ),
  payment_approved: (l, d) =>
    withLink(
      l,
      [
        l === "ar"
          ? `تم قبول دفعتك ${sar(l, d.amount)} في «${d.circleName}» ✅`
          : `Your ${sar(l, d.amount)} payment in "${d.circleName}" was approved ✅`,
        d.months.length > 0
          ? l === "ar"
            ? `الأشهر المغطاة: ${d.months.join("، ")}`
            : `Months covered: ${d.months.join(", ")}`
          : null,
      ],
      d.link,
      OPEN
    ),
  payment_rejected: (l, d) =>
    withLink(
      l,
      [
        l === "ar"
          ? `تم رفض دفعتك ${sar(l, d.amount)} في «${d.circleName}».`
          : `Your ${sar(l, d.amount)} payment in "${d.circleName}" was declined.`,
        d.note ? (l === "ar" ? `السبب: ${d.note}` : `Reason: ${d.note}`) : null,
        l === "ar"
          ? "يمكنك إرسال إيصال جديد."
          : "You can submit a new receipt.",
      ],
      d.link,
      OPEN
    ),
  payout_sent: (l, d) =>
    withLink(
      l,
      [
        l === "ar"
          ? `تم تحويل مبلغ الاستلام ${sar(l, d.amount)} من «${d.circleName}» 🎉`
          : `Your ${sar(l, d.amount)} payout from "${d.circleName}" was sent 🎉`,
        d.month
          ? l === "ar"
            ? `شهر الاستلام: ${d.month}`
            : `Payout month: ${d.month}`
          : null,
        d.deducted
          ? l === "ar"
            ? `بعد خصم قسط الشهر: ${sar(l, d.deducted)}`
            : `After deducting that month's payment: ${sar(l, d.deducted)}`
          : null,
      ],
      d.link,
      OPEN
    ),
  // Arabic follows the manager's own monthly message.
  reminder_window_open: (l, d) =>
    withLink(
      l,
      l === "ar"
        ? [
            "بسم الله الرحمن الرحيم",
            "السلام عليكم",
            "",
            `حان وقت تسليم الجمعية للشهر #${d.monthIndex} (${d.month}) في «${d.circleName}»`,
            `المستحق: ${sar(l, d.amount)} (حتى يوم ${COLLECTION_CLOSES_DAY})`,
            d.payTo ? "" : null,
            ...payToLines(l, d.payTo),
          ]
        : [
            `Payment for month #${d.monthIndex} (${d.month}) in "${d.circleName}" is now open`,
            `Due: ${sar(l, d.amount)} (until the ${COLLECTION_CLOSES_DAY}th)`,
            ...payToLines(l, d.payTo),
          ],
      d.link,
      OPEN
    ),
  reminder_window_closing: (l, d) =>
    withLink(
      l,
      [
        l === "ar"
          ? `تذكير: ينتهي باب دفع شهر ${d.month} في «${d.circleName}» قريبًا ⏰`
          : `Reminder: payment for ${d.month} in "${d.circleName}" closes soon ⏰`,
        l === "ar"
          ? `المستحق: ${sar(l, d.amount)} (آخر يوم: ${COLLECTION_CLOSES_DAY})`
          : `Due: ${sar(l, d.amount)} (last day: the ${COLLECTION_CLOSES_DAY}th)`,
        ...payToLines(l, d.payTo),
      ],
      d.link,
      OPEN
    ),
  reminder_overdue: (l, d) =>
    withLink(
      l,
      [
        l === "ar"
          ? `دفعة شهر ${d.month} في «${d.circleName}» متأخرة`
          : `Your payment for ${d.month} in "${d.circleName}" is overdue`,
        l === "ar"
          ? `المتبقي: ${sar(l, d.amount)}. يرجى السداد في أقرب وقت.`
          : `Remaining: ${sar(l, d.amount)}. Please pay as soon as you can.`,
        ...payToLines(l, d.payTo),
      ],
      d.link,
      OPEN
    ),
  // Never mentions transferring: the member has nothing to do.
  reminder_turn: (l, d) =>
    withLink(
      l,
      [
        l === "ar"
          ? `دورك في الاستلام من «${d.circleName}»: ${d.month} 🎉`
          : `It's your turn to receive from "${d.circleName}": ${d.month} 🎉`,
        l === "ar"
          ? `يصلك ${sar(l, d.amount)} بعد خصم قسط هذا الشهر (${sar(l, d.deducted)}).`
          : `You'll receive ${sar(l, d.amount)} after this month's payment (${sar(l, d.deducted)}) is deducted.`,
      ],
      d.link,
      OPEN
    ),
  reminder_iban_missing: (l, d) =>
    withLink(
      l,
      [
        l === "ar"
          ? `اقترب شهر استلامك في «${d.circleName}» (${d.month}) 🎉`
          : `Your payout month in "${d.circleName}" is coming up (${d.month}) 🎉`,
        l === "ar"
          ? "أضف رقم الآيبان في حسابك ليتم تحويل المبلغ إليك."
          : "Add your IBAN to your account so the payout can be sent.",
      ],
      d.link,
      { ar: "إضافة الآيبان", en: "Add IBAN" }
    ),
}

export function renderMessage(
  type: NotificationEventType,
  locale: NotificationLocale,
  data: MessageData
): string {
  return renderers[type](locale, data)
}

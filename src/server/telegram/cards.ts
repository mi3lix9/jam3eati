import type { NotificationLocale } from "@/db/schema"
import {
  loadRegistrationReview,
  type PendingRegistration,
} from "@/server/manager/circles-core"
import { loadReviewPayment } from "@/server/manager/payments-core"
import type { ReviewPayment } from "@/server/manager/payments-core"
import { readUpload } from "@/server/uploads"

import { tg, TelegramError } from "./api"
import { cb, reviewKeyboard } from "./keyboards"

/** Telegram caption limit. */
export const CAPTION_LIMIT = 1024

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"])

export function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`
}

export function paymentCardText(
  p: ReviewPayment,
  locale: NotificationLocale
): string {
  const sar = locale === "ar" ? "ر.س" : "SAR"
  const lines = [`${p.memberName} — ${p.circleName}`, `${p.amount} ${sar}`]
  if (p.note) lines.push(p.note)
  return lines.join("\n")
}

export function registrationCardText(
  r: PendingRegistration,
  locale: NotificationLocale
): string {
  const sar = locale === "ar" ? "ر.س" : "SAR"
  const slots = locale === "ar" ? "حصص" : "slots"
  return `${r.memberName} — ${r.circleName}\n${r.slotCount} ${slots} · ${r.monthlyDue} ${sar}`
}

/**
 * Sends a payment for review: the receipt as photo (or document for PDFs)
 * captioned with `text`, with Approve/Reject buttons. Falls back to a plain
 * message with the buttons when the receipt cannot be read or sent.
 */
export async function sendPaymentCard(input: {
  chatId: string
  locale: NotificationLocale
  paymentId: string
  /** Defaults to a text built from the payment. */
  text?: string
}): Promise<void> {
  const { chatId, locale, paymentId } = input
  const review = await loadReviewPayment(paymentId)
  const text =
    input.text ?? (review ? paymentCardText(review, locale) : paymentId)
  const reply_markup = reviewKeyboard(
    locale,
    cb.approvePayment(paymentId),
    cb.rejectPayment(paymentId),
    review
      ? `/manager/circles/${review.circleId}?receipt=${paymentId}`
      : "/manager"
  )
  let file: File | null = null
  if (review) {
    try {
      const upload = await readUpload(review.receiptPath)
      const ext = review.receiptPath.split(".").pop() ?? "bin"
      file = new File([new Uint8Array(upload.body)], `receipt.${ext}`, {
        type: upload.contentType,
      })
    } catch (error) {
      console.error("telegram: receipt unreadable", paymentId, error)
    }
  }
  if (file) {
    const caption = clip(text, CAPTION_LIMIT)
    try {
      if (IMAGE_TYPES.has(file.type)) {
        try {
          await tg("sendPhoto", {
            chat_id: chatId,
            photo: file,
            caption,
            reply_markup,
          })
          return
        } catch (error) {
          // Bad photo dimensions etc.: send it as a document instead.
          if (!(error instanceof TelegramError) || error.code !== 400)
            throw error
        }
      }
      await tg("sendDocument", {
        chat_id: chatId,
        document: file,
        caption,
        reply_markup,
      })
      return
    } catch (error) {
      if (error instanceof TelegramError && error.code === 429) throw error
      console.error("telegram: receipt send failed", paymentId, error)
    }
  }
  await tg("sendMessage", { chat_id: chatId, text, reply_markup })
}

/** Sends a pending registration with Approve/Reject buttons. */
export async function sendRegistrationCard(input: {
  chatId: string
  locale: NotificationLocale
  membershipId: string
  text?: string
}): Promise<void> {
  const { chatId, locale, membershipId } = input
  const review = await loadRegistrationReview(membershipId)
  const text =
    input.text ?? (review ? registrationCardText(review, locale) : membershipId)
  await tg("sendMessage", {
    chat_id: chatId,
    text,
    reply_markup: reviewKeyboard(
      locale,
      cb.approveRegistration(membershipId),
      cb.rejectRegistrationChoice(membershipId),
      review ? `/manager/circles/${review.circleId}` : "/manager"
    ),
  })
}

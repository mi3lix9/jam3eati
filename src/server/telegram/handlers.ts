/**
 * Update handlers of the bot worker: linking, status widgets, the receipt pay
 * flow, manager review actions. One entry point, `handleUpdate`; the polling
 * loop (bot.ts) catches whatever it throws. Private chats only.
 */
import type { NotificationLocale } from "@/db/schema"
import {
  approveMembershipAs,
  loadPendingRegistrations,
  rejectMembershipAs,
} from "@/server/manager/circles-core"
import {
  approvePaymentAs,
  loadPaymentQueue,
  rejectPaymentAs,
} from "@/server/manager/payments-core"
import {
  loadMemberCircles,
  submitPaymentAs,
} from "@/server/member/circles-core"
import type { MemberCircle } from "@/server/member/circles-core"
import {
  consumeTelegramLinkToken,
  findUserByPhone,
  findUserByTelegramChat,
  linkTelegram,
  unlinkTelegram,
  updateNotificationSettings,
} from "@/server/notify/settings"
import type { LinkedUser } from "@/server/notify/settings"

import { downloadTelegramFile, tg, TelegramError } from "./api"
import {
  CAPTION_LIMIT,
  clip,
  paymentCardText,
  registrationCardText,
  sendPaymentCard,
  sendRegistrationCard,
} from "./cards"
import {
  cb,
  keyboard,
  mainMenu,
  openAppButton,
  parseCallback,
  rejectChoiceKeyboard,
} from "./keyboards"
import type { Callback, InlineKeyboard } from "./keyboards"
import { errorText, guessLocale, strings } from "./messages"
import { pendingReasons, pendingReceipts } from "./state"
import type {
  TgCallbackQuery,
  TgMessage,
  TgUpdate,
  TgUser,
  TgWidgetQuery,
} from "./types"
import {
  statusChatData,
  statusSummary,
  statusWidgetHtml,
} from "./widgets/status"

const MAX_FILE_BYTES = 10 * 1024 * 1024
const DOCUMENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
])
const EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
}
const MAX_MONTH_BUTTONS = 12
const MAX_CARDS = 20
const MAX_REASON = 500

export async function handleUpdate(update: TgUpdate): Promise<void> {
  if (update.message) await handleMessage(update.message)
  else if (update.callback_query) await handleCallback(update.callback_query)
  else if (update.widget_query) await handleWidgetQuery(update.widget_query)
}

// ---------------------------------------------------------------- helpers

function send(
  chatId: string | number,
  text: string,
  extra: Record<string, unknown> = {}
): Promise<unknown> {
  return tg("sendMessage", { chat_id: chatId, text, ...extra })
}

function isNotModified(error: unknown): boolean {
  return (
    error instanceof TelegramError && error.description.includes("not modified")
  )
}

/** Edits a card's text or caption; `markup` undefined removes the keyboard. */
async function editCard(
  chatId: string | number,
  messageId: number,
  hasMedia: boolean,
  text: string,
  markup: InlineKeyboard | undefined
): Promise<void> {
  const reply_markup = markup ?? { inline_keyboard: [] }
  try {
    if (hasMedia) {
      await tg("editMessageCaption", {
        chat_id: chatId,
        message_id: messageId,
        caption: clip(text, CAPTION_LIMIT),
        reply_markup,
      })
    } else {
      await tg("editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        text,
        reply_markup,
      })
    }
  } catch (error) {
    if (!isNotModified(error)) throw error
  }
}

/** Appends the outcome line to a review card and removes its buttons. */
async function finishCard(
  chatId: string | number,
  messageId: number,
  hasMedia: boolean,
  original: string,
  line: string
): Promise<void> {
  const room = hasMedia ? CAPTION_LIMIT : 4000
  const text = `${clip(original, room - line.length - 2)}\n\n${line}`
  await editCard(chatId, messageId, hasMedia, text, undefined)
}

function messageHasMedia(m: TgMessage): boolean {
  return Boolean(m.photo || m.document)
}

function localeOf(user: LinkedUser | null, from?: TgUser): NotificationLocale {
  return user ? user.settings.locale : guessLocale(from?.language_code)
}

async function sendMenu(chatId: string, user: LinkedUser): Promise<void> {
  const locale = user.settings.locale
  await send(chatId, strings(locale).greeting(user.name), {
    reply_markup: mainMenu(locale, user.role),
  })
}

// --------------------------------------------------------------- messages

async function handleMessage(msg: TgMessage): Promise<void> {
  const from = msg.from
  if (msg.chat.type !== "private" || !from || from.is_bot) return
  const chatId = String(from.id)
  const user = await findUserByTelegramChat(chatId)
  const locale = localeOf(user, from)
  const s = strings(locale)

  if (msg.contact) return handleContact(msg, locale)

  if (msg.text?.startsWith("/")) {
    pendingReasons.delete(chatId)
    const [head, ...rest] = msg.text.split(/\s+/)
    const command = head.slice(1).split("@")[0].toLowerCase()
    return handleCommand(command, rest.join(" "), from, user, locale)
  }

  if (!user) return void (await send(chatId, s.notLinked))
  if (user.banned) return void (await send(chatId, s.banned))

  if (msg.photo || msg.document) return handleReceipt(msg, user)
  if (msg.text) return handleReasonText(msg, user)
}

async function handleCommand(
  command: string,
  arg: string,
  from: TgUser,
  user: LinkedUser | null,
  locale: NotificationLocale
): Promise<void> {
  const chatId = String(from.id)
  const s = strings(locale)
  if (command === "start") {
    if (arg) return linkWithToken(arg.trim(), from, locale)
    if (!user) return welcome(chatId, locale)
    if (user.banned) return void (await send(chatId, s.banned))
    return sendMenu(chatId, user)
  }
  if (command === "help") return void (await send(chatId, s.help))
  if (!user) return void (await send(chatId, s.notLinked))
  if (user.banned) return void (await send(chatId, s.banned))
  switch (command) {
    case "status":
      return sendStatus(chatId, user)
    case "pay":
      return void (await send(chatId, s.payHelp))
    case "pending":
      return sendPending(chatId, user)
    case "unlink":
      await unlinkTelegram(user.id)
      return void (await send(chatId, s.unlinked, {
        reply_markup: { remove_keyboard: true },
      }))
    default:
      return void (await send(chatId, s.help))
  }
}

async function welcome(
  chatId: string,
  locale: NotificationLocale
): Promise<void> {
  const s = strings(locale)
  await send(chatId, s.welcomeUnlinked, {
    reply_markup: {
      keyboard: [[{ text: s.shareContact, request_contact: true }]],
      resize_keyboard: true,
      one_time_keyboard: true,
    },
  })
}

/** Links the chat and confirms; refuses (and unlinks) disabled accounts. */
async function completeLink(
  userId: string,
  from: TgUser,
  fallback: NotificationLocale
): Promise<void> {
  const chatId = String(from.id)
  await linkTelegram({
    userId,
    chatId,
    username: from.username ?? null,
  })
  const linked = await findUserByTelegramChat(chatId)
  if (!linked) return
  if (linked.banned) {
    await unlinkTelegram(userId)
    await send(chatId, strings(fallback).banned, {
      reply_markup: { remove_keyboard: true },
    })
    return
  }
  const s = strings(linked.settings.locale)
  await send(chatId, s.linkedOk(linked.name), {
    reply_markup: { remove_keyboard: true },
  })
  await sendMenu(chatId, linked)
}

async function linkWithToken(
  token: string,
  from: TgUser,
  locale: NotificationLocale
): Promise<void> {
  const userId = await consumeTelegramLinkToken(token)
  if (!userId) {
    await send(from.id, strings(locale).linkTokenInvalid)
    return
  }
  await completeLink(userId, from, locale)
}

async function handleContact(
  msg: TgMessage,
  locale: NotificationLocale
): Promise<void> {
  const from = msg.from!
  const contact = msg.contact!
  const s = strings(locale)
  if (contact.user_id !== from.id) {
    await send(from.id, s.contactNotOwn)
    return
  }
  const found = await findUserByPhone(contact.phone_number)
  if (!found) {
    await send(from.id, s.contactNoAccount, {
      reply_markup: { remove_keyboard: true },
    })
    return
  }
  await completeLink(found.id, from, locale)
}

// ----------------------------------------------------------------- status

async function sendStatus(chatId: string, user: LinkedUser): Promise<void> {
  const locale = user.settings.locale
  const circles = await loadMemberCircles(user.id)
  if (circles.length === 0) {
    await send(chatId, strings(locale).noCircles)
    return
  }
  for (const mc of circles) await sendStatusCard(chatId, locale, mc)
}

async function sendStatusCard(
  chatId: string,
  locale: NotificationLocale,
  mc: MemberCircle
): Promise<void> {
  const caption = statusSummary(mc, locale)
  const reply_markup = keyboard([
    [openAppButton(locale, `/me/circles/${mc.membershipId}`)],
  ])
  try {
    await tg("sendWidget", {
      chat_id: chatId,
      html: statusWidgetHtml(locale),
      caption,
      allow_queries: true,
      chat_data: statusChatData(mc),
      reply_markup,
    })
  } catch (error) {
    console.error("telegram: sendWidget failed, using text", error)
    await send(chatId, caption, { reply_markup })
  }
}

/** Widget requests: "r:<membershipId>" refresh, "p:<membershipId>" pay help. */
async function handleWidgetQuery(q: TgWidgetQuery): Promise<void> {
  let answer = "err"
  try {
    const user = await findUserByTelegramChat(String(q.from.id))
    const [action, id] = (q.data ?? "").split(":")
    if (user && !user.banned && id && q.chat?.type === "private") {
      const locale = user.settings.locale
      const circles = await loadMemberCircles(user.id)
      const mc = circles.find((c) => c.membershipId === id)
      if (mc && action === "r" && q.message_id !== undefined) {
        try {
          await tg("editMessageWidgetData", {
            chat_id: q.chat.id,
            message_id: q.message_id,
            chat_data: statusChatData(mc),
          })
        } catch (error) {
          if (!isNotModified(error)) throw error
        }
        try {
          await tg("editMessageCaption", {
            chat_id: q.chat.id,
            message_id: q.message_id,
            caption: statusSummary(mc, locale),
          })
        } catch {
          // Caption edits are best effort; the widget data is what matters.
        }
        answer = "ok"
      } else if (mc && action === "p") {
        await send(q.chat.id, strings(locale).payHelpFor(mc.circleName))
        answer = "ok"
      }
    }
  } catch (error) {
    console.error("telegram: widget query failed", error)
  }
  await tg("answerWidgetQuery", { widget_query_id: q.id, data: answer })
}

// -------------------------------------------------------------- pay flow

async function handleReceipt(msg: TgMessage, user: LinkedUser): Promise<void> {
  const chatId = String(msg.chat.id)
  const locale = user.settings.locale
  const s = strings(locale)
  let file: { fileId: string; type: string; size?: number } | null = null
  if (msg.photo?.length) {
    const largest = msg.photo[msg.photo.length - 1]
    file = {
      fileId: largest.file_id,
      type: "image/jpeg",
      size: largest.file_size,
    }
  } else if (msg.document) {
    const type = msg.document.mime_type ?? ""
    if (DOCUMENT_TYPES.has(type)) {
      file = {
        fileId: msg.document.file_id,
        type,
        size: msg.document.file_size,
      }
    }
  }
  if (!file || (file.size ?? 0) > MAX_FILE_BYTES) {
    await send(chatId, s.unsupportedFile)
    return
  }
  const payable = (await loadMemberCircles(user.id)).filter(
    (c) => c.payableMonths > 0
  )
  if (payable.length === 0) {
    await send(chatId, s.nothingToPay)
    return
  }
  pendingReceipts.set(chatId, {
    fileId: file.fileId,
    type: file.type,
    name: `receipt.${EXTENSION[file.type]}`,
    membershipId: payable.length === 1 ? payable[0].membershipId : undefined,
  })
  if (payable.length === 1) {
    await send(chatId, s.pickMonths(payable[0].monthlyDue), {
      reply_markup: monthsKeyboard(locale, payable[0].payableMonths),
    })
    return
  }
  await send(chatId, s.pickCircle, {
    reply_markup: keyboard([
      ...payable.map((c) => [
        { text: c.circleName, callback_data: cb.payCircle(c.membershipId) },
      ]),
      [{ text: s.cancel, callback_data: cb.payCancel }],
    ]),
  })
}

function monthsKeyboard(
  locale: NotificationLocale,
  payable: number
): InlineKeyboard {
  const s = strings(locale)
  const buttons = Array.from(
    { length: Math.min(payable, MAX_MONTH_BUTTONS) },
    (_, i) => ({
      text: s.monthsLabel(i + 1),
      callback_data: cb.payMonths(i + 1),
    })
  )
  const rows = []
  for (let i = 0; i < buttons.length; i += 3) rows.push(buttons.slice(i, i + 3))
  rows.push([{ text: s.cancel, callback_data: cb.payCancel }])
  return keyboard(rows)!
}

async function handlePayCallback(
  c: Extract<Callback, { kind: "pay_circle" | "pay_months" | "pay_cancel" }>,
  user: LinkedUser,
  message: TgMessage,
  answer: (text?: string, alert?: boolean) => Promise<void>
): Promise<void> {
  const chatId = String(message.chat.id)
  const locale = user.settings.locale
  const s = strings(locale)
  const edit = (text: string, markup?: InlineKeyboard) =>
    editCard(chatId, message.message_id, false, text, markup)

  if (c.kind === "pay_cancel") {
    pendingReceipts.delete(chatId)
    await answer()
    await edit(s.cancelled)
    return
  }
  const state = pendingReceipts.get(chatId)
  if (!state) {
    await answer(s.expired, true)
    await edit(s.expired).catch(() => undefined)
    return
  }
  const circles = await loadMemberCircles(user.id)
  if (c.kind === "pay_circle") {
    const mc = circles.find(
      (x) => x.membershipId === c.id && x.payableMonths > 0
    )
    if (!mc) {
      await answer(s.errors.forbidden, true)
      return
    }
    pendingReceipts.set(chatId, { ...state, membershipId: mc.membershipId })
    await answer()
    await edit(
      s.pickMonths(mc.monthlyDue),
      monthsKeyboard(locale, mc.payableMonths)
    )
    return
  }
  const mc = circles.find((x) => x.membershipId === state.membershipId)
  if (!mc) {
    await answer(s.expired, true)
    return
  }
  // Consume the state first so a double tap cannot submit twice.
  pendingReceipts.delete(chatId)
  await answer(s.uploading)
  try {
    const receipt = await downloadTelegramFile(
      state.fileId,
      state.name,
      state.type
    )
    await submitPaymentAs(user.id, {
      membershipId: mc.membershipId,
      months: c.months,
      receipt,
    })
    await edit(s.submitted(c.months * mc.monthlyDue, mc.circleName))
  } catch (error) {
    console.error("telegram: submit payment failed", error)
    await edit(errorText(locale, error))
  }
}

// ---------------------------------------------------------------- reviews

async function sendPending(chatId: string, user: LinkedUser): Promise<void> {
  const locale = user.settings.locale
  const s = strings(locale)
  if (user.role !== "admin") {
    await send(chatId, s.managersOnly)
    return
  }
  const [queue, registrations] = await Promise.all([
    loadPaymentQueue(),
    loadPendingRegistrations(),
  ])
  if (queue.pending.length === 0 && registrations.length === 0) {
    await send(chatId, s.nothingPending)
    return
  }
  await send(
    chatId,
    s.pendingSummary(queue.pending.length, registrations.length)
  )
  for (const p of queue.pending.slice(0, MAX_CARDS)) {
    await sendPaymentCard({
      chatId,
      locale,
      paymentId: p.id,
      text: paymentCardText(p, locale),
    })
  }
  for (const r of registrations.slice(0, MAX_CARDS)) {
    await sendRegistrationCard({
      chatId,
      locale,
      membershipId: r.membershipId,
      text: registrationCardText(r, locale),
    })
  }
}

function askReason(
  chatId: string,
  locale: NotificationLocale,
  pending: {
    kind: "payment" | "registration"
    id: string
    message: TgMessage
  }
): Promise<unknown> {
  const s = strings(locale)
  pendingReasons.set(chatId, {
    kind: pending.kind,
    id: pending.id,
    messageId: pending.message.message_id,
    hasMedia: messageHasMedia(pending.message),
    originalText: pending.message.caption ?? pending.message.text ?? "",
  })
  return send(chatId, s.askReason, {
    reply_markup: {
      force_reply: true,
      input_field_placeholder: s.askReasonPlaceholder,
    },
  })
}

/** The manager's written rejection reason (answer to the ForceReply prompt). */
async function handleReasonText(
  msg: TgMessage,
  user: LinkedUser
): Promise<void> {
  const chatId = String(msg.chat.id)
  const s = strings(user.settings.locale)
  const pending = pendingReasons.get(chatId)
  if (!pending) return
  if (user.role !== "admin") return
  const note = (msg.text ?? "").trim().slice(0, MAX_REASON)
  if (!note) return
  pendingReasons.delete(chatId)
  let line: string
  try {
    if (pending.kind === "payment") {
      await rejectPaymentAs(user.id, pending.id, note)
    } else {
      await rejectMembershipAs(user.id, pending.id, note)
    }
    line = s.rejectedByNote(user.name, note)
  } catch (error) {
    if (isAlreadyReviewed(error)) line = s.alreadyReviewed
    else {
      await send(chatId, errorText(user.settings.locale, error))
      return
    }
  }
  await finishCard(
    chatId,
    pending.messageId,
    pending.hasMedia,
    pending.originalText,
    line
  )
  await send(chatId, s.reviewDone)
}

function isAlreadyReviewed(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message === "not_pending" || error.message === "not_reviewable")
  )
}

async function handleReviewCallback(
  c: Extract<Callback, { kind: "payment" | "registration" }>,
  user: LinkedUser,
  message: TgMessage,
  answer: (text?: string, alert?: boolean) => Promise<void>
): Promise<void> {
  const chatId = String(message.chat.id)
  const locale = user.settings.locale
  const s = strings(locale)
  if (user.role !== "admin") {
    await answer(s.managersOnly, true)
    return
  }
  const media = messageHasMedia(message)
  const original = message.caption ?? message.text ?? ""
  const finish = (line: string) =>
    finishCard(chatId, message.message_id, media, original, line)

  if (c.action === "reject_choice") {
    await answer()
    await tg("editMessageReplyMarkup", {
      chat_id: chatId,
      message_id: message.message_id,
      reply_markup: rejectChoiceKeyboard(locale, c.id),
    })
    return
  }
  if (
    c.action === "reject_note" ||
    (c.kind === "payment" && c.action === "reject")
  ) {
    await answer()
    await askReason(chatId, locale, {
      kind: c.kind,
      id: c.id,
      message,
    })
    return
  }
  try {
    if (c.kind === "payment") await approvePaymentAs(user.id, c.id)
    else if (c.action === "approve") await approveMembershipAs(user.id, c.id)
    else await rejectMembershipAs(user.id, c.id, null)
    await answer(s.reviewDone)
    await finish(
      c.action === "approve" ? s.approvedBy(user.name) : s.rejectedBy(user.name)
    )
  } catch (error) {
    if (isAlreadyReviewed(error)) {
      await answer(s.alreadyReviewed)
      await finish(s.alreadyReviewed)
    } else {
      await answer(errorText(locale, error), true)
    }
  }
}

// -------------------------------------------------------------- callbacks

async function handleCallback(q: TgCallbackQuery): Promise<void> {
  let answered = false
  const answer = async (text?: string, alert = false): Promise<void> => {
    if (answered) return
    answered = true
    await tg("answerCallbackQuery", {
      callback_query_id: q.id,
      text,
      show_alert: alert || undefined,
    })
  }
  try {
    const message = q.message
    if (message && message.chat.type !== "private") return await answer()
    const user = await findUserByTelegramChat(String(q.from.id))
    const s = strings(localeOf(user, q.from))
    if (!user) return await answer(s.notLinked, true)
    if (user.banned) return await answer(s.banned, true)
    const parsed = parseCallback(q.data)
    if (!parsed || !message) return await answer()

    if (parsed.kind === "menu")
      return await handleMenu(parsed.action, user, answer)
    if (parsed.kind === "payment" || parsed.kind === "registration")
      return await handleReviewCallback(parsed, user, message, answer)
    return await handlePayCallback(parsed, user, message, answer)
  } catch (error) {
    console.error("telegram: callback failed", q.data, error)
    await answer(strings(localeOf(null, q.from)).generic, true).catch(
      () => undefined
    )
  }
}

async function handleMenu(
  action: "s" | "p" | "l" | "r",
  user: LinkedUser,
  answer: (text?: string, alert?: boolean) => Promise<void>
): Promise<void> {
  const chatId = user.settings.telegramChatId ?? ""
  const s = strings(user.settings.locale)
  await answer()
  if (action === "s") return sendStatus(chatId, user)
  if (action === "p") return void (await send(chatId, s.payHelp))
  if (action === "r") return sendPending(chatId, user)
  const locale: NotificationLocale = user.settings.locale === "ar" ? "en" : "ar"
  await updateNotificationSettings(user.id, { locale })
  const updated = await findUserByTelegramChat(chatId)
  await send(chatId, strings(locale).languageChanged)
  if (updated) await sendMenu(chatId, updated)
}

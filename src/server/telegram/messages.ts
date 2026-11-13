import type { NotificationLocale } from "@/db/schema"

/** Bot strings. `ar` must satisfy the shape of `en`, so the locales cannot drift. */
const en = {
  welcomeUnlinked:
    "Welcome to Jam3eati 👋\nTo link your account, tap the button below to share your phone number, or open the link from your account page on the website.",
  shareContact: "📱 Share my number",
  linkedOk: (name: string) => `✅ Linked to ${name}.`,
  linkTokenInvalid:
    "This link is invalid or expired. Create a new one from your account page on the website.",
  contactNotOwn: "Please share your own phone number using the button.",
  contactNoAccount:
    "No account uses this number. Ask the manager to add you, or use the link from your account page on the website.",
  banned: "This account is disabled.",
  greeting: (name: string) => `Hello ${name} 👋 What would you like to do?`,
  notLinked: "Your Telegram is not linked yet. Send /start to link it.",
  unlinked: "Unlinked. You will no longer get notifications here.",
  menuStatus: "📊 My status",
  menuPay: "💳 Pay",
  menuApp: "🌐 Open app",
  menuPending: "🧾 Pending reviews",
  menuLanguage: "🌐 العربية",
  openInApp: "Open in app",
  help: "Commands:\n/start – menu\n/status – my circles\n/pay – send a receipt\n/pending – pending reviews (managers)\n/unlink – unlink this chat\n\nTo pay, just send the transfer receipt as a photo or PDF.",
  noCircles: "You are not in any circle yet.",
  statusPending: "Pending approval",
  statusApproved: "Approved",
  statusRejected: "Rejected",
  windowOpen: "window open",
  windowClosed: "window closed",
  summary: (p: {
    circle: string
    status: string
    due: number
    month: string
    overdue: number
    pending: number
    payout: string
  }) =>
    [
      `${p.circle} — ${p.status}`,
      `Monthly due: ${p.due} SAR`,
      `Collection: ${p.month}`,
      `Overdue: ${p.overdue} · Pending payments: ${p.pending}`,
      `Payout: ${p.payout}`,
    ].join("\n"),
  collectionNone: "not started",
  collectionEnded: "ended",
  collectionMonth: (m: number, open: string) => `month ${m} (${open})`,
  payoutNone: "not assigned yet",
  payoutMonth: (m: number, sent: boolean) =>
    `month ${m}${sent ? " ✅ paid out" : ""}`,
  payHelp:
    "Send the transfer receipt here as a photo or PDF (up to 10 MB) and I will submit it for the manager's review.",
  payHelpFor: (circle: string) =>
    `To pay for “${circle}”, send the transfer receipt here as a photo or PDF (up to 10 MB).`,
  nothingToPay: "You have nothing to pay right now.",
  pickCircle: "Which circle is this receipt for?",
  pickMonths: (due: number) =>
    `How many months does this transfer cover? (${due} SAR per month)`,
  monthsLabel: (n: number) => (n === 1 ? "1 month" : `${n} months`),
  cancel: "Cancel",
  cancelled: "Cancelled.",
  expired: "This request expired. Please send the receipt again.",
  uploading: "Submitting…",
  submitted: (amount: number, circle: string) =>
    `✅ Receipt submitted: ${amount} SAR for “${circle}”. You will be notified when the manager reviews it.`,
  unsupportedFile:
    "Unsupported file. Send a JPEG, PNG or WebP photo, or a PDF, up to 10 MB.",
  managersOnly: "This is for managers only.",
  nothingPending: "Nothing pending ✅",
  approve: "Approve ✅",
  reject: "Reject ❌",
  rejectNoNote: "Reject without a reason",
  rejectWithNote: "Write a reason",
  approvedBy: (name: string) => `✅ Approved by ${name}`,
  rejectedBy: (name: string) => `❌ Rejected by ${name}`,
  rejectedByNote: (name: string, note: string) =>
    `❌ Rejected by ${name}: ${note}`,
  alreadyReviewed: "ℹ️ Already reviewed (maybe on the website).",
  askReason: "Why is it rejected? Reply to this message with the reason.",
  askReasonPlaceholder: "Reason",
  reasonExpired: "That request expired. Tap Reject again.",
  reviewDone: "Done",
  refreshed: "Refreshed",
  languageChanged: "Language changed to English.",
  pendingSummary: (payments: number, regs: number) =>
    `Pending: ${payments} payment(s), ${regs} registration(s).`,
  generic: "Something went wrong. Please try again.",
  errors: {
    not_pending: "This payment was already reviewed.",
    not_reviewable: "This registration was already reviewed.",
    not_found: "Not found.",
    forbidden: "Not allowed.",
    membership_not_approved: "Your registration is not approved yet.",
    circle_not_active: "The circle hasn't started yet.",
    invalid_file: "Unsupported file, or larger than 10 MB.",
    invalid_input: "Invalid input.",
    invalid_amount: "The amount must be a multiple of the monthly due.",
    exceeds_remaining: "That is more than you still owe.",
    circle_not_draft: "Can't change this after the circle is activated.",
    no_shares: "This registration has no slots.",
    membership_has_payments: "Can't reject a member who has payments.",
  } as Record<string, string>,
}

export type Strings = typeof en

const ar: Strings = {
  welcomeUnlinked:
    "أهلًا بك في جمعيتي 👋\nلربط حسابك اضغط الزر أدناه لمشاركة رقم جوالك، أو افتح الرابط من صفحة حسابك في الموقع.",
  shareContact: "📱 مشاركة رقمي",
  linkedOk: (name) => `✅ تم الربط بحساب ${name}.`,
  linkTokenInvalid:
    "الرابط غير صالح أو منتهي. أنشئ رابطًا جديدًا من صفحة حسابك في الموقع.",
  contactNotOwn: "من فضلك شارك رقمك أنت باستخدام الزر.",
  contactNoAccount:
    "لا يوجد حساب بهذا الرقم. اطلب من المدير إضافتك، أو استخدم الرابط من صفحة حسابك في الموقع.",
  banned: "هذا الحساب موقوف.",
  greeting: (name) => `أهلًا ${name} 👋 ماذا تريد أن تفعل؟`,
  notLinked: "حسابك في تيليجرام غير مربوط. أرسل /start للربط.",
  unlinked: "تم فك الربط. لن تصلك الإشعارات هنا.",
  menuStatus: "📊 حالتي",
  menuPay: "💳 دفع",
  menuApp: "🌐 فتح التطبيق",
  menuPending: "🧾 طلبات المراجعة",
  menuLanguage: "🌐 English",
  openInApp: "فتح في التطبيق",
  help: "الأوامر:\n/start – القائمة\n/status – جمعياتي\n/pay – إرسال إيصال\n/pending – طلبات المراجعة (للمدير)\n/unlink – فك الربط\n\nللدفع أرسل إيصال التحويل كصورة أو ملف PDF.",
  noCircles: "أنت لست في أي جمعية بعد.",
  statusPending: "بانتظار الموافقة",
  statusApproved: "مقبول",
  statusRejected: "مرفوض",
  windowOpen: "باب السداد مفتوح",
  windowClosed: "باب السداد مغلق",
  summary: (p) =>
    [
      `${p.circle} — ${p.status}`,
      `القسط الشهري: ${p.due} ر.س`,
      `التحصيل: ${p.month}`,
      `متأخر: ${p.overdue} · دفعات معلقة: ${p.pending}`,
      `الاستلام: ${p.payout}`,
    ].join("\n"),
  collectionNone: "لم يبدأ",
  collectionEnded: "انتهى",
  collectionMonth: (m, open) => `الشهر ${m} (${open})`,
  payoutNone: "لم يحدد بعد",
  payoutMonth: (m, sent) => `الشهر ${m}${sent ? " ✅ تم الصرف" : ""}`,
  payHelp:
    "أرسل إيصال التحويل هنا كصورة أو ملف PDF (حتى 10 ميجابايت) وسأرسله للمدير للمراجعة.",
  payHelpFor: (circle) =>
    `للدفع في «${circle}» أرسل إيصال التحويل هنا كصورة أو PDF (حتى 10 ميجابايت).`,
  nothingToPay: "لا يوجد عليك شيء للدفع حاليًا.",
  pickCircle: "لأي جمعية هذا الإيصال؟",
  pickMonths: (due) => `كم شهرًا يغطي هذا التحويل؟ (${due} ر.س للشهر)`,
  monthsLabel: (n) => (n === 1 ? "شهر" : `${n} أشهر`),
  cancel: "إلغاء",
  cancelled: "تم الإلغاء.",
  expired: "انتهت صلاحية الطلب. أرسل الإيصال من جديد.",
  uploading: "جارٍ الإرسال…",
  submitted: (amount, circle) =>
    `✅ تم إرسال الإيصال: ${amount} ر.س في «${circle}». سيصلك إشعار عند مراجعة المدير.`,
  unsupportedFile:
    "ملف غير مدعوم. أرسل صورة JPEG أو PNG أو WebP أو ملف PDF حتى 10 ميجابايت.",
  managersOnly: "هذا للمدراء فقط.",
  nothingPending: "لا يوجد شيء معلق ✅",
  approve: "قبول ✅",
  reject: "رفض ❌",
  rejectNoNote: "رفض بدون سبب",
  rejectWithNote: "كتابة السبب",
  approvedBy: (name) => `✅ تمت الموافقة بواسطة ${name}`,
  rejectedBy: (name) => `❌ تم الرفض بواسطة ${name}`,
  rejectedByNote: (name, note) => `❌ تم الرفض بواسطة ${name}: ${note}`,
  alreadyReviewed: "ℹ️ تمت المراجعة مسبقًا (ربما من الموقع).",
  askReason: "ما سبب الرفض؟ ردّ على هذه الرسالة بالسبب.",
  askReasonPlaceholder: "السبب",
  reasonExpired: "انتهت صلاحية الطلب. اضغط رفض من جديد.",
  reviewDone: "تم",
  refreshed: "تم التحديث",
  languageChanged: "تم تغيير اللغة إلى العربية.",
  pendingSummary: (payments, regs) =>
    `معلّق: ${payments} دفعة، ${regs} طلب تسجيل.`,
  generic: "حدث خطأ. حاول مرة أخرى.",
  errors: {
    not_pending: "تمت مراجعة هذه الدفعة مسبقًا.",
    not_reviewable: "تمت مراجعة هذا التسجيل مسبقًا.",
    not_found: "غير موجود.",
    forbidden: "غير مسموح.",
    membership_not_approved: "لم تتم الموافقة على تسجيلك بعد.",
    circle_not_active: "الجمعية لم تبدأ بعد.",
    invalid_file: "الملف غير مدعوم أو أكبر من 10 ميجابايت.",
    invalid_input: "البيانات غير صحيحة.",
    invalid_amount: "المبلغ يجب أن يكون من مضاعفات القسط الشهري.",
    exceeds_remaining: "المبلغ أكبر من المتبقي عليك.",
    circle_not_draft: "لا يمكن التعديل بعد تفعيل الجمعية.",
    no_shares: "هذا التسجيل بدون حصص.",
    membership_has_payments: "لا يمكن رفض عضو لديه دفعات.",
  },
}

export function strings(locale: NotificationLocale): Strings {
  return locale === "en" ? en : ar
}

/** Unlinked users get Arabic unless their Telegram client language is English. */
export function guessLocale(languageCode?: string): NotificationLocale {
  return languageCode?.toLowerCase().startsWith("en") ? "en" : "ar"
}

/** Friendly text for a thrown action error (codes from the action functions). */
export function errorText(locale: NotificationLocale, error: unknown): string {
  const s = strings(locale)
  const code = error instanceof Error ? error.message : ""
  return s.errors[code] ?? s.generic
}

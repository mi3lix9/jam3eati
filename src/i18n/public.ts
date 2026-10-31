/** Public registration page (/j/$inviteCode). */
const ar = {
  "public.hero.invited": "دعوة للتسجيل في جمعية",
  "public.hero.monthly": "القسط الشهري للحصة",
  "public.hero.payout": "تستلم عن كل حصة",
  "public.hero.duration": "مدة الجمعية",
  "public.hero.slotsLeft": "الحصص المتاحة",
  "public.hero.slotsLeftValue": "{free} من {total}",
  "public.hero.period": "الفترة",

  "public.slots.title": "اختر شهر الاستلام",
  "public.slots.description":
    "كل حصة تدفع {amount} شهريًا وتستلم {payout} مرة واحدة في الشهر الذي تختاره. يمكنك اختيار أكثر من حصة.",
  "public.slots.max": "الحد الأقصى {max} لكل شخص.",
  "public.slots.free": "متبقي {free} من {total}",
  "public.slots.available": "متاح",
  "public.slots.full": "ممتلئ",
  "public.slots.pick": "اختيار",
  "public.slots.picked": "تم الاختيار",
  "public.slots.increase": "إضافة حصة في {month}",
  "public.slots.decrease": "إزالة حصة من {month}",

  "public.form.title": "بياناتك",
  "public.form.description":
    "سننشئ لك حسابًا لتتابع طلبك وأقساطك. ستدخل لاحقًا برقم جوالك وكلمة المرور.",
  "public.form.name": "الاسم الكامل",
  "public.form.nameInvalid": "اكتب اسمك (حرفان على الأقل)",
  "public.form.phone": "رقم الجوال",
  "public.form.phoneHint": "رقم سعودي يبدأ بـ 05",
  "public.form.phoneSavedAs": "سيكون اسم الدخول: {phone}",
  "public.form.phoneTakenTitle": "لديك حساب بهذا الرقم",
  "public.form.phoneTakenDescription":
    "سجّل الدخول بكلمة مرورك وستعود إلى هذه الصفحة لإكمال التسجيل.",
  "public.form.signInContinue": "تسجيل الدخول والمتابعة",
  "public.form.password": "كلمة المرور",
  "public.form.passwordHint": "6 أحرف على الأقل",
  "public.form.passwordInvalid": "كلمة المرور يجب ألا تقل عن 6 أحرف",
  "public.form.showPassword": "إظهار كلمة المرور",
  "public.form.hidePassword": "إخفاء كلمة المرور",
  "public.form.haveAccount": "لديك حساب؟",
  "public.form.signIn": "سجّل الدخول",

  "public.account.signedInTitle": "ستسجّل بحسابك",
  "public.account.notYou": "لست أنت؟",

  "public.cta.pickFirst": "اختر حصة واحدة على الأقل",
  "public.cta.selected": "{slots} · القسط الشهري",
  "public.cta.payout": "تستلم إجمالًا {amount}",
  "public.cta.submit": "تسجيل",

  "public.done.signInToFollow": "تم التسجيل. سجّل الدخول لمتابعة طلبك.",

  "public.viewer.pending.title": "طلبك قيد المراجعة",
  "public.viewer.pending.description":
    "سجّلت في هذه الجمعية، وسيراجع المدير طلبك قريبًا.",
  "public.viewer.approved.title": "أنت عضو في هذه الجمعية",
  "public.viewer.approved.description":
    "تمت الموافقة على تسجيلك. تابع حصصك وأقساطك من صفحتك.",
  "public.viewer.rejected.title": "لم يُقبل طلبك",
  "public.viewer.rejected.description":
    "اعتذر المدير عن قبول تسجيلك في هذه الجمعية.",
  "public.viewer.open": "عرض حالة طلبي",
  "public.viewer.reapply":
    "لم يُقبل طلبك السابق. يمكنك اختيار حصص جديدة وإرسال طلب جديد.",

  "public.closed.title": "التسجيل مغلق",
  "public.closed.description": "أغلق المدير التسجيل في هذه الجمعية حاليًا.",
  "public.closed.fullTitle": "اكتملت الحصص",
  "public.closed.fullDescription":
    "حُجزت جميع الحصص في هذه الجمعية. تواصل مع المدير إن رغبت في الانتظار.",
  "public.closed.signIn": "سجّل الدخول إن كنت مسجّلًا",

  "public.notFound.title": "الرابط غير صالح",
  "public.notFound.description":
    "ربما تغيّر رابط التسجيل. اطلب الرابط الجديد من مدير الجمعية.",
} as const

const en: Record<keyof typeof ar, string> = {
  "public.hero.invited": "You're invited to join",
  "public.hero.monthly": "Monthly per slot",
  "public.hero.payout": "Payout per slot",
  "public.hero.duration": "Duration",
  "public.hero.slotsLeft": "Slots left",
  "public.hero.slotsLeftValue": "{free} of {total}",
  "public.hero.period": "Period",

  "public.slots.title": "Choose your payout month",
  "public.slots.description":
    "Each slot pays {amount} a month and receives {payout} once, in the month you pick. You can take more than one slot.",
  "public.slots.max": "Maximum {max} per person.",
  "public.slots.free": "{free} of {total} left",
  "public.slots.available": "Available",
  "public.slots.full": "Full",
  "public.slots.pick": "Pick",
  "public.slots.picked": "Picked",
  "public.slots.increase": "Add a slot in {month}",
  "public.slots.decrease": "Remove a slot from {month}",

  "public.form.title": "Your details",
  "public.form.description":
    "We'll create an account so you can follow your registration and payments. You'll sign in with your phone number and password.",
  "public.form.name": "Full name",
  "public.form.nameInvalid": "Enter your name (at least 2 letters)",
  "public.form.phone": "Phone number",
  "public.form.phoneHint": "Saudi mobile starting with 05",
  "public.form.phoneSavedAs": "Your sign-in will be: {phone}",
  "public.form.phoneTakenTitle": "You already have an account",
  "public.form.phoneTakenDescription":
    "Sign in with your password and you'll come back here to finish registering.",
  "public.form.signInContinue": "Sign in and continue",
  "public.form.password": "Password",
  "public.form.passwordHint": "At least 6 characters",
  "public.form.passwordInvalid": "Password must be at least 6 characters",
  "public.form.showPassword": "Show password",
  "public.form.hidePassword": "Hide password",
  "public.form.haveAccount": "Have an account?",
  "public.form.signIn": "Sign in",

  "public.account.signedInTitle": "Registering with your account",
  "public.account.notYou": "Not you?",

  "public.cta.pickFirst": "Pick at least one slot",
  "public.cta.selected": "{slots} · monthly payment",
  "public.cta.payout": "You receive {amount} in total",
  "public.cta.submit": "Register",

  "public.done.signInToFollow": "Registered. Sign in to follow your request.",

  "public.viewer.pending.title": "Your registration is under review",
  "public.viewer.pending.description":
    "You registered for this circle; the manager will review it shortly.",
  "public.viewer.approved.title": "You're a member of this circle",
  "public.viewer.approved.description":
    "Your registration was approved. Follow your slots and payments from your page.",
  "public.viewer.rejected.title": "Your registration wasn't accepted",
  "public.viewer.rejected.description":
    "The manager declined your registration for this circle.",
  "public.viewer.open": "View my registration",
  "public.viewer.reapply":
    "Your earlier request wasn't accepted. You can pick new slots and send a new request.",

  "public.closed.title": "Registration is closed",
  "public.closed.description":
    "The manager has closed registration for this circle for now.",
  "public.closed.fullTitle": "All slots are taken",
  "public.closed.fullDescription":
    "Every slot in this circle is reserved. Contact the manager if you'd like to wait for one.",
  "public.closed.signIn": "Sign in if you registered",

  "public.notFound.title": "This link isn't valid",
  "public.notFound.description":
    "The registration link may have changed. Ask the circle's manager for the new one.",
}

export const publicPage = { ar, en }

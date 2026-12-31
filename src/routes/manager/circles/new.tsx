import { useState } from "react"
import {
  Link,
  createFileRoute,
  useHydrated,
  useRouter,
} from "@tanstack/react-router"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CalculatorIcon,
  CircleCheckBigIcon,
  PlusIcon,
} from "lucide-react"
import { cn } from "cn"
import { toast } from "sonner"

import { NumberField, digitsOnly } from "@/components/stepper"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import {
  useCount,
  useFormatMoney,
  useFormatMonth,
  useFormatNumber,
  useLocale,
  useT,
} from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import { getAppOrigin } from "@/lib/origin"
import { calendarMonth, circleCalculator } from "@/server/domain"
import type { CircleCalculation } from "@/server/domain"
import { createCircle } from "@/server/manager/circles"
import type { CircleSummary } from "@/server/manager/circles"

import { ShareLinkCard } from "../-components/share-link"

export const Route = createFileRoute("/manager/circles/new")({
  loader: () => getAppOrigin(),
  head: () => ({ meta: [{ title: "جمعية جديدة · جمعيتي" }] }),
  component: NewCirclePage,
})

const MAX_CAPACITY = 5000
const AMOUNT_PRESETS = [500, 1000, 2000, 5000]
const DURATION_PRESETS = [6, 10, 12, 20]

/** Fields per step, in the order they are checked. */
const STEPS = [
  { title: "manager.create.step1", fields: ["name", "baseAmount"] },
  {
    title: "manager.create.step2",
    fields: ["durationMonths", "slotsPerMonth", "maxSlotsPerPerson"],
  },
  { title: "manager.create.step3", fields: [] },
] as const

function thisMonth(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
}

interface FormState {
  name: string
  baseAmount: string
  durationMonths: string
  slotsPerMonth: string
  startMonth: string
  limitSlots: boolean
  maxSlotsPerPerson: string
}

type FormErrors = Partial<Record<keyof FormState, string>>

function BackLink() {
  const t = useT()
  const locale = useLocale()
  const BackIcon = locale === "ar" ? ArrowRightIcon : ArrowLeftIcon
  return (
    <Button variant="ghost" className="-ms-2 h-10 self-start" asChild>
      <Link to="/manager">
        <BackIcon />
        {t("manager.circles.title")}
      </Link>
    </Button>
  )
}

function NewCirclePage() {
  const t = useT()
  const origin = Route.useLoaderData()
  const [created, setCreated] = useState<
    | (Pick<
        CircleSummary,
        "id" | "name" | "baseAmount" | "durationMonths" | "inviteCode"
      > & { calculator: CircleCalculation })
    | null
  >(null)

  if (created) {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-5">
        <div className="flex flex-col items-center gap-3 pt-2 text-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-success/15 text-emerald-700 dark:text-success [&_svg]:size-8">
            <CircleCheckBigIcon />
          </span>
          <h1 className="text-2xl font-bold">
            {t("manager.create.doneTitle")}
          </h1>
          <p className="leading-6 text-muted-foreground">
            {t("manager.create.doneDescription", { name: created.name })}
          </p>
        </div>
        <ShareLinkCard
          origin={origin}
          circle={{ ...created, status: "draft", registrationOpen: true }}
        />
        <div className="grid gap-2 sm:grid-cols-2">
          <Button className="h-12 rounded-xl text-base" asChild>
            <Link
              to="/manager/circles/$circleId"
              params={{ circleId: created.id }}
            >
              {t("manager.create.manage")}
            </Link>
          </Button>
          <Button
            variant="outline"
            className="h-12 rounded-xl text-base"
            onClick={() => setCreated(null)}
          >
            <PlusIcon />
            {t("manager.create.another")}
          </Button>
        </div>
      </div>
    )
  }

  return <CreateForm onCreated={setCreated} />
}

function CreateForm({
  onCreated,
}: {
  onCreated: (
    circle: Pick<
      CircleSummary,
      "id" | "name" | "baseAmount" | "durationMonths" | "inviteCode"
    > & {
      calculator: CircleCalculation
    }
  ) => void
}) {
  const t = useT()
  const router = useRouter()
  const hydrated = useHydrated()
  const formatMoney = useFormatMoney()
  const formatMonth = useFormatMonth()
  const formatNumber = useFormatNumber()
  const count = useCount()
  const BackIcon = useLocale() === "ar" ? ArrowRightIcon : ArrowLeftIcon
  const [form, setForm] = useState<FormState>({
    name: "",
    baseAmount: "1000",
    durationMonths: "10",
    slotsPerMonth: "1",
    startMonth: thisMonth(),
    limitSlots: false,
    maxSlotsPerPerson: "2",
  })
  const [step, setStep] = useState(0)
  const [errors, setErrors] = useState<FormErrors>({})
  const [pending, setPending] = useState(false)

  function set<TKey extends keyof FormState>(
    key: TKey,
    value: FormState[TKey]
  ) {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((e) => ({ ...e, [key]: undefined }))
  }

  const baseAmount = Number(form.baseAmount)
  const durationMonths = Number(form.durationMonths)
  const slotsPerMonth = Number(form.slotsPerMonth)
  let calc: CircleCalculation | null = null
  try {
    calc = circleCalculator({
      baseAmount,
      durationMonths,
      slotsPerMonth,
      startMonth: form.startMonth,
    })
  } catch {
    calc = null
  }

  const submitLabel =
    step === STEPS.length - 1 ? "manager.circle.create" : "manager.create.next"

  const startOptions = Array.from({ length: 27 }, (_, i) =>
    calendarMonth(thisMonth(), i - 2)
  )

  function validate(): FormErrors {
    const next: FormErrors = {}
    const name = form.name.trim()
    if (name.length < 2 || name.length > 100)
      next.name = t("manager.create.nameInvalid")
    if (!(baseAmount >= 1 && baseAmount <= 10_000_000)) {
      next.baseAmount = t("manager.create.amountInvalid")
    }
    if (!(
      Number.isInteger(durationMonths) &&
      durationMonths >= 2 &&
      durationMonths <= 120
    )) {
      next.durationMonths = t("manager.create.durationInvalid")
    }
    if (!(
      Number.isInteger(slotsPerMonth) &&
      slotsPerMonth >= 1 &&
      slotsPerMonth <= 1000
    )) {
      next.slotsPerMonth = t("manager.create.slotsInvalid")
    } else if (slotsPerMonth * durationMonths > MAX_CAPACITY) {
      next.slotsPerMonth = t("manager.create.capacityInvalid", {
        max: formatNumber(MAX_CAPACITY),
      })
    }
    const max = Number(form.maxSlotsPerPerson)
    if (
      form.limitSlots &&
      !(Number.isInteger(max) && max >= 1 && max <= 1000)
    ) {
      next.maxSlotsPerPerson = t("manager.create.maxInvalid")
    }
    return next
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = validate()
    const isLast = step === STEPS.length - 1
    // Only this step's fields; the last step checks everything again.
    const invalid = STEPS.findIndex(
      (s, i) => (isLast || i === step) && s.fields.some((f) => next[f])
    )
    if (invalid !== -1) {
      setErrors(next)
      setStep(invalid)
      const first = STEPS[invalid].fields.find((f) => next[f])
      requestAnimationFrame(() =>
        document.getElementById(`circle-${first}`)?.focus()
      )
      return
    }
    if (!isLast) {
      setErrors({})
      setStep(step + 1)
      window.scrollTo({ top: 0 })
      return
    }
    setPending(true)
    try {
      const data = {
        name: form.name.trim(),
        baseAmount,
        durationMonths,
        slotsPerMonth,
        startMonth: form.startMonth,
        maxSlotsPerPerson: form.limitSlots
          ? Number(form.maxSlotsPerPerson)
          : null,
      }
      const { id, inviteCode } = await createCircle({ data })
      toast.success(t("manager.circle.created"))
      await router.invalidate()
      onCreated({ id, inviteCode, ...data, calculator: calc! })
      window.scrollTo({ top: 0 })
    } catch (error) {
      toast.error(errorMessage(t, error))
    } finally {
      setPending(false)
    }
  }

  return (
    <form
      method="post"
      noValidate
      onSubmit={onSubmit}
      className="flex flex-col gap-4 pb-24 md:pb-0"
    >
      {step === 0 ? (
        <BackLink />
      ) : (
        <Button
          type="button"
          variant="ghost"
          className="-ms-2 h-11 self-start"
          onClick={() => setStep(step - 1)}
        >
          <BackIcon />
          {t("common.back")}
        </Button>
      )}
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{t(STEPS[step].title)}</h1>
        <p className="text-sm text-muted-foreground tabular-nums">
          {t("manager.create.stepOf", {
            step: step + 1,
            total: STEPS.length,
          })}
        </p>
        <div aria-hidden className="mt-2 flex gap-1.5">
          {STEPS.map((s, i) => (
            <span
              key={s.title}
              className={cn(
                "h-1 flex-1 rounded-full",
                i <= step ? "bg-primary" : "bg-border"
              )}
            />
          ))}
        </div>
      </div>

      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col rounded-2xl border bg-card p-4 sm:p-5">
          {step === 0 && (
            <FieldGroup className="gap-5">
              <Field data-invalid={!!errors.name || undefined}>
                <FieldLabel htmlFor="circle-name">
                  {t("manager.circle.name")}
                </FieldLabel>
                <Input
                  id="circle-name"
                  autoComplete="off"
                  placeholder={t("manager.create.namePlaceholder")}
                  className="h-12 rounded-xl px-3.5"
                  aria-invalid={!!errors.name || undefined}
                  value={form.name}
                  onChange={(e) => set("name", e.currentTarget.value)}
                />
                {errors.name && <FieldError>{errors.name}</FieldError>}
              </Field>

              <Field data-invalid={!!errors.baseAmount || undefined}>
                <FieldLabel htmlFor="circle-baseAmount">
                  {t("manager.create.amount")}
                </FieldLabel>
                <div className="relative">
                  <Input
                    id="circle-baseAmount"
                    inputMode="numeric"
                    dir="ltr"
                    autoComplete="off"
                    className="h-12 rounded-xl pr-14 pl-3.5 text-lg font-semibold tabular-nums rtl:pr-3.5 rtl:pl-14 rtl:text-right"
                    aria-invalid={!!errors.baseAmount || undefined}
                    value={form.baseAmount}
                    onChange={(e) =>
                      set("baseAmount", digitsOnly(e.currentTarget.value))
                    }
                  />
                  <span className="pointer-events-none absolute inset-y-0 end-3.5 flex items-center text-sm text-muted-foreground">
                    {t("common.currency")}
                  </span>
                </div>
                <Presets
                  values={AMOUNT_PRESETS}
                  current={baseAmount}
                  format={formatNumber}
                  onPick={(v) => set("baseAmount", String(v))}
                />
                {errors.baseAmount && (
                  <FieldError>{errors.baseAmount}</FieldError>
                )}
              </Field>
            </FieldGroup>
          )}
          {step === 1 && (
            <FieldGroup className="gap-5">
              <Field data-invalid={!!errors.durationMonths || undefined}>
                <FieldLabel htmlFor="circle-durationMonths">
                  {t("manager.circle.duration")}
                </FieldLabel>
                <NumberField
                  id="circle-durationMonths"
                  value={form.durationMonths}
                  onChange={(v) => set("durationMonths", v)}
                  min={2}
                  max={120}
                  invalid={!!errors.durationMonths}
                  decreaseLabel={t("manager.create.fewer")}
                  increaseLabel={t("manager.create.more")}
                />
                <Presets
                  values={DURATION_PRESETS}
                  current={durationMonths}
                  format={formatNumber}
                  onPick={(v) => set("durationMonths", String(v))}
                />
                {errors.durationMonths && (
                  <FieldError>{errors.durationMonths}</FieldError>
                )}
              </Field>

              <Field data-invalid={!!errors.slotsPerMonth || undefined}>
                <FieldLabel htmlFor="circle-slotsPerMonth">
                  {t("manager.create.slotsPerMonth")}
                </FieldLabel>
                <NumberField
                  id="circle-slotsPerMonth"
                  value={form.slotsPerMonth}
                  onChange={(v) => set("slotsPerMonth", v)}
                  min={1}
                  max={1000}
                  invalid={!!errors.slotsPerMonth}
                  decreaseLabel={t("manager.create.fewer")}
                  increaseLabel={t("manager.create.more")}
                />
                {errors.slotsPerMonth ? (
                  <FieldError>{errors.slotsPerMonth}</FieldError>
                ) : (
                  <FieldDescription>
                    {t("manager.create.slotsPerMonthHint")}
                  </FieldDescription>
                )}
              </Field>

              <Field>
                <FieldLabel htmlFor="circle-startMonth">
                  {t("manager.circle.startMonth")}
                </FieldLabel>
                <Select
                  value={form.startMonth}
                  onValueChange={(v) => set("startMonth", v)}
                >
                  <SelectTrigger
                    id="circle-startMonth"
                    className="h-12! w-full rounded-xl px-3.5"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper" className="max-h-72">
                    {startOptions.map((m) => (
                      <SelectItem key={m} value={m} className="min-h-10">
                        {formatMonth(m)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field data-invalid={!!errors.maxSlotsPerPerson || undefined}>
                <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
                  <span className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium">
                      {t("manager.create.limit")}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {form.limitSlots
                        ? t("manager.create.limitOn")
                        : t("manager.create.limitOff")}
                    </span>
                  </span>
                  <Switch
                    checked={form.limitSlots}
                    onCheckedChange={(v) => set("limitSlots", v)}
                  />
                </label>
                {form.limitSlots && (
                  <NumberField
                    id="circle-maxSlotsPerPerson"
                    value={form.maxSlotsPerPerson}
                    onChange={(v) => set("maxSlotsPerPerson", v)}
                    min={1}
                    max={1000}
                    invalid={!!errors.maxSlotsPerPerson}
                    decreaseLabel={t("manager.create.fewer")}
                    increaseLabel={t("manager.create.more")}
                  />
                )}
                {errors.maxSlotsPerPerson && (
                  <FieldError>{errors.maxSlotsPerPerson}</FieldError>
                )}
              </Field>
            </FieldGroup>
          )}
          {step === 2 && (
            <dl className="divide-y">
              {[
                [t("manager.circle.name"), form.name.trim()],
                [t("manager.create.amount"), formatMoney(baseAmount)],
                [t("manager.circle.duration"), count("month", durationMonths)],
                [t("manager.create.slotsPerMonth"), form.slotsPerMonth],
                [t("manager.circle.startMonth"), formatMonth(form.startMonth)],
                [
                  t("manager.create.limit"),
                  form.limitSlots
                    ? count("slot", Number(form.maxSlotsPerPerson))
                    : t("manager.info.noLimit"),
                ],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 py-3">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="text-end font-semibold tabular-nums">
                    <bdi>{value}</bdi>
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        <aside
          className={cn(
            "flex-col gap-3 md:sticky md:top-20 md:flex",
            step === STEPS.length - 1 ? "flex" : "hidden"
          )}
        >
          <CalculatorPanel
            calc={calc}
            baseAmount={baseAmount}
            slotsPerMonth={slotsPerMonth}
            startMonth={form.startMonth}
          />
          <Button
            type="submit"
            className="hidden h-12 rounded-xl text-base md:inline-flex"
            disabled={pending || !hydrated}
          >
            {pending && <Spinner />}
            {t(submitLabel)}
          </Button>
        </aside>
      </div>

      {/* Phones: the payout and the CTA stay under the thumb. */}
      <div className="fixed inset-x-0 bottom-16 z-30 border-t bg-background/90 px-4 py-3 backdrop-blur-md supports-backdrop-filter:bg-background/80 md:hidden">
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-xs text-muted-foreground">
              {t("manager.calc.payoutPerSlot")}
            </span>
            <span className="text-lg font-bold tabular-nums">
              {calc ? formatMoney(calc.payoutPerSlot) : "—"}
            </span>
          </div>
          <Button
            type="submit"
            className="h-12 rounded-xl px-6 text-base"
            disabled={pending || !hydrated}
          >
            {pending && <Spinner />}
            {t(submitLabel)}
          </Button>
        </div>
      </div>
    </form>
  )
}

function Presets({
  values,
  current,
  format,
  onPick,
}: {
  values: number[]
  current: number
  format: (n: number) => string
  onPick: (value: number) => void
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {values.map((v) => (
        <button
          key={v}
          type="button"
          onClick={() => onPick(v)}
          className={cn(
            "h-9 min-w-14 rounded-full border px-3 text-sm font-medium tabular-nums transition-colors",
            v === current
              ? "border-primary bg-primary/10 text-primary"
              : "text-muted-foreground hover:bg-muted"
          )}
        >
          {format(v)}
        </button>
      ))}
    </div>
  )
}

/** Live numbers as the manager types. */
function CalculatorPanel({
  calc,
  baseAmount,
  slotsPerMonth,
  startMonth,
}: {
  calc: CircleCalculation | null
  baseAmount: number
  slotsPerMonth: number
  startMonth: string
}) {
  const t = useT()
  const count = useCount()
  const formatMoney = useFormatMoney()
  const formatMonth = useFormatMonth()

  return (
    <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-teal-700 to-teal-900 p-5 text-white dark:from-teal-800 dark:to-teal-950">
      <div className="flex items-center gap-2 text-sm text-white/80">
        <CalculatorIcon className="size-4" />
        {t("manager.calc.title")}
      </div>
      {calc ? (
        <>
          <div className="mt-4 flex flex-col gap-0.5">
            <span className="text-sm text-white/75">
              {t("manager.calc.payoutPerSlot")}
            </span>
            <span className="text-3xl font-bold text-amber-200 tabular-nums">
              {formatMoney(calc.payoutPerSlot)}
            </span>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-2">
            <CalcStat
              label={t("manager.calc.totalSlots")}
              value={count("slot", calc.totalSlots)}
            />
            <CalcStat
              label={t("manager.calc.monthlyCollection")}
              value={formatMoney(calc.monthlyCollection)}
            />
            <CalcStat
              label={t("manager.calc.monthlyPot")}
              value={formatMoney(calc.monthlyPayoutPot)}
            />
            <CalcStat
              label={t("manager.calc.endMonth")}
              value={formatMonth(calc.endMonth)}
            />
          </dl>
          <p className="mt-4 text-sm leading-6 text-white/80">
            {t("manager.calc.explain", {
              slots: count("slot", calc.totalSlots),
              amount: formatMoney(baseAmount),
              receivers: count("slot", slotsPerMonth),
              payout: formatMoney(calc.payoutPerSlot),
              start: formatMonth(startMonth),
              end: formatMonth(calc.endMonth),
            })}
          </p>
        </>
      ) : (
        <p className="mt-4 text-sm leading-6 text-white/80">
          {t("manager.calc.incomplete")}
        </p>
      )}
    </section>
  )
}

function CalcStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl bg-white/10 p-2.5">
      <dt className="text-xs text-white/70">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  )
}

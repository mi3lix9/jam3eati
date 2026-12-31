import { useState } from "react"
import { Link, createFileRoute, useRouter } from "@tanstack/react-router"
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  KeyRoundIcon,
  PlusIcon,
  UserRoundIcon,
} from "lucide-react"
import { toast } from "sonner"

import { BottomSheet } from "@/components/bottom-sheet"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { useLocale, useT } from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import type { IssuedCredentials, Person } from "@/server/manager/members"
import {
  createMember,
  listPeople,
  resetMemberPassword,
  setMemberBanned,
} from "@/server/manager/members"

import { ContactButtons } from "./-components/contact-buttons"
import { CredentialsSheet } from "./-components/credentials-sheet"
import { ConfirmAction } from "./-components/shared"

export const Route = createFileRoute("/manager/members")({
  loader: () => listPeople(),
  component: PeoplePage,
})

function PeoplePage() {
  const t = useT()
  const people = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  const [credentials, setCredentials] = useState<IssuedCredentials | null>(null)
  const [adding, setAdding] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const NextIcon = useLocale() === "ar" ? ChevronLeftIcon : ChevronRightIcon
  const words = query.trim().toLowerCase()
  const shown = people.filter(
    (p) =>
      p.name.toLowerCase().includes(words) ||
      (p.phone ?? p.username ?? "").includes(words)
  )

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold">{t("manager.people.title")}</h1>
        <Button
          className="h-11 rounded-xl px-4"
          onClick={() => setAdding(true)}
        >
          <PlusIcon />
          {t("manager.people.new")}
        </Button>
      </div>
      {people.length === 0 ? (
        <Empty className="rounded-2xl border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <UserRoundIcon />
            </EmptyMedia>
            <EmptyTitle>{t("manager.people.emptyTitle")}</EmptyTitle>
            <EmptyDescription>
              {t("manager.people.emptyDescription")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <Input
            type="search"
            className="h-12 rounded-xl bg-card px-3.5"
            aria-label={t("manager.people.search")}
            placeholder={t("manager.people.search")}
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
          {shown.length === 0 ? (
            <p className="py-8 text-center text-muted-foreground">
              {t("manager.people.noMatch")}
            </p>
          ) : (
            <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
              {shown.map((person) => (
                <li key={person.id}>
                  <button
                    type="button"
                    onClick={() => setOpenId(person.id)}
                    className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-start transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
                  >
                    <span
                      aria-hidden
                      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary font-semibold text-secondary-foreground"
                    >
                      {person.name.trim().charAt(0)}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <bdi className="truncate font-semibold">
                        {person.name}
                      </bdi>
                      <span
                        dir="ltr"
                        className="self-start text-sm text-muted-foreground tabular-nums"
                      >
                        {person.phone ?? person.username}
                      </span>
                    </span>
                    <PersonBadges person={person} />
                    <NextIcon className="size-5 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <PersonSheet
        person={people.find((p) => p.id === openId) ?? null}
        isSelf={openId === user.id}
        onClose={() => setOpenId(null)}
        onCredentials={(issued) => {
          setOpenId(null)
          setCredentials(issued)
        }}
      />
      <NewMemberSheet
        open={adding}
        onClose={() => setAdding(false)}
        onCreated={setCredentials}
      />
      <CredentialsSheet
        credentials={credentials}
        onClose={() => setCredentials(null)}
      />
    </div>
  )
}

function PersonBadges({ person }: { person: Person }) {
  const t = useT()
  return (
    <>
      {person.role === "admin" && (
        <Badge variant="outline">{t("manager.people.roleAdmin")}</Badge>
      )}
      {person.banned && (
        <Badge variant="destructive">{t("manager.people.disabled")}</Badge>
      )}
    </>
  )
}

/** Contact, their circles, and what the manager can do with the account. */
function PersonSheet({
  person,
  isSelf,
  onClose,
  onCredentials,
}: {
  person: Person | null
  isSelf: boolean
  onClose: () => void
  onCredentials: (credentials: IssuedCredentials) => void
}) {
  const t = useT()
  const router = useRouter()
  const NextIcon = useLocale() === "ar" ? ChevronLeftIcon : ChevronRightIcon
  return (
    <BottomSheet
      open={person !== null}
      onClose={onClose}
      title={
        person && (
          <span className="flex flex-wrap items-center gap-2">
            <bdi>{person.name}</bdi>
            <PersonBadges person={person} />
          </span>
        )
      }
    >
      {person && (
        <div className="flex flex-col gap-4">
          <ContactButtons phone={person.phone ?? person.username} />
          <section className="flex flex-col gap-2">
            <h3 className="font-semibold">{t("manager.home.circles")}</h3>
            {person.circles.length === 0 ? (
              <p className="text-muted-foreground">
                {t("manager.people.noCircles")}
              </p>
            ) : (
              <ul className="divide-y overflow-hidden rounded-2xl border">
                {person.circles.map((c) => (
                  <li key={c.membershipId}>
                    <Link
                      to="/manager/circles/$circleId"
                      params={{ circleId: c.id }}
                      search={{ member: c.membershipId }}
                      className="flex min-h-13 items-center gap-2 px-4 py-2 font-medium outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
                    >
                      <span className="min-w-0 flex-1 truncate">{c.name}</span>
                      <NextIcon className="size-5 shrink-0 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {!isSelf && (
            <div className="flex flex-col gap-1">
              <ConfirmAction
                trigger={
                  <Button variant="secondary" className="h-12 rounded-xl">
                    <KeyRoundIcon />
                    {t("manager.people.resetPassword")}
                  </Button>
                }
                title={t("manager.people.resetPassword")}
                description={t("manager.people.resetConfirm", {
                  name: person.name,
                })}
                confirmLabel={t("common.confirm")}
                onConfirm={async () => {
                  onCredentials(
                    await resetMemberPassword({ data: { userId: person.id } })
                  )
                }}
              />
              <ConfirmAction
                trigger={
                  <Button
                    variant="ghost"
                    className={
                      person.banned
                        ? "h-12 rounded-xl"
                        : "h-12 rounded-xl text-destructive hover:text-destructive"
                    }
                  >
                    {t(
                      person.banned
                        ? "manager.people.enable"
                        : "manager.people.disable"
                    )}
                  </Button>
                }
                title={t(
                  person.banned
                    ? "manager.people.enable"
                    : "manager.people.disable"
                )}
                description={
                  person.banned
                    ? undefined
                    : t("manager.people.disableConfirm", { name: person.name })
                }
                confirmLabel={t(
                  person.banned
                    ? "manager.people.enable"
                    : "manager.people.disable"
                )}
                destructive={!person.banned}
                onConfirm={async () => {
                  await setMemberBanned({
                    data: { userId: person.id, banned: !person.banned },
                  })
                  toast.success(
                    t(
                      person.banned
                        ? "manager.people.enabledToast"
                        : "manager.people.disabledToast"
                    )
                  )
                  await router.invalidate()
                }}
              />
            </div>
          )}
        </div>
      )}
    </BottomSheet>
  )
}

function NewMemberSheet({
  open,
  onClose,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  onCreated: (c: IssuedCredentials) => void
}) {
  const t = useT()
  const router = useRouter()
  const [pending, setPending] = useState(false)

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setPending(true)
    try {
      const credentials = await createMember({
        data: {
          name: String(form.get("name")),
          phone: String(form.get("phone")),
        },
      })
      onClose()
      onCreated(credentials)
      await router.invalidate()
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setPending(false)
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={t("manager.people.new")}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="member-name">
              {t("manager.people.name")}
            </FieldLabel>
            <Input
              className="h-12 rounded-xl"
              id="member-name"
              name="name"
              required
              autoComplete="off"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="member-phone">
              {t("manager.people.phone")}
            </FieldLabel>
            <Input
              className="h-12 rounded-xl"
              id="member-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              dir="ltr"
              placeholder="05xxxxxxxx"
              required
              autoComplete="off"
            />
            <FieldDescription>{t("manager.people.phoneHint")}</FieldDescription>
          </Field>
        </FieldGroup>
        <Button
          type="submit"
          className="h-12 rounded-xl text-base"
          disabled={pending}
        >
          {pending && <Spinner />}
          {t("manager.people.create")}
        </Button>
      </form>
    </BottomSheet>
  )
}

import { useState } from "react"
import { createFileRoute, useRouter } from "@tanstack/react-router"
import { KeyRoundIcon, PlusIcon, UserRoundIcon } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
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
import { useT } from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import type { IssuedCredentials, Person } from "@/server/manager/members"
import {
  createMember,
  listPeople,
  resetMemberPassword,
  setMemberBanned,
} from "@/server/manager/members"

import { CredentialsDialog } from "./-components/credentials-dialog"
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t("manager.people.title")}</h1>
        <NewMemberDialog onCreated={setCredentials} />
      </div>
      {people.length === 0 ? (
        <Empty className="border">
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
        <Card className="py-0">
          <CardContent className="divide-y px-0">
            {people.map((person) => (
              <PersonRow
                key={person.id}
                person={person}
                isSelf={person.id === user.id}
                onCredentials={setCredentials}
              />
            ))}
          </CardContent>
        </Card>
      )}
      <CredentialsDialog
        credentials={credentials}
        onClose={() => setCredentials(null)}
      />
    </div>
  )
}

function PersonRow({
  person,
  isSelf,
  onCredentials,
}: {
  person: Person
  isSelf: boolean
  onCredentials: (credentials: IssuedCredentials) => void
}) {
  const t = useT()
  const router = useRouter()
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate font-medium">{person.name}</span>
          {person.role === "admin" && (
            <Badge variant="outline">{t("manager.people.roleAdmin")}</Badge>
          )}
          {person.banned && (
            <Badge variant="destructive">{t("manager.people.disabled")}</Badge>
          )}
        </div>
        <span dir="ltr" className="self-start text-sm text-muted-foreground">
          {person.phone ?? person.username}
        </span>
      </div>
      {!isSelf && (
        <div className="flex items-center gap-1">
          <ConfirmAction
            trigger={
              <Button variant="outline" size="sm">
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
              <Button variant={person.banned ? "outline" : "ghost"} size="sm">
                {person.banned
                  ? t("manager.people.enable")
                  : t("manager.people.disable")}
              </Button>
            }
            title={
              person.banned
                ? t("manager.people.enable")
                : t("manager.people.disable")
            }
            description={
              person.banned
                ? undefined
                : t("manager.people.disableConfirm", { name: person.name })
            }
            confirmLabel={
              person.banned
                ? t("manager.people.enable")
                : t("manager.people.disable")
            }
            destructive={!person.banned}
            onConfirm={async () => {
              await setMemberBanned({
                data: { userId: person.id, banned: !person.banned },
              })
              toast.success(
                person.banned
                  ? t("manager.people.enabledToast")
                  : t("manager.people.disabledToast")
              )
              await router.invalidate()
            }}
          />
        </div>
      )}
    </div>
  )
}

function NewMemberDialog({
  onCreated,
}: {
  onCreated: (c: IssuedCredentials) => void
}) {
  const t = useT()
  const router = useRouter()
  const [open, setOpen] = useState(false)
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
      setOpen(false)
      onCreated(credentials)
      await router.invalidate()
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <PlusIcon />
          {t("manager.people.new")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={onSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{t("manager.people.new")}</DialogTitle>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="member-name">
                {t("manager.people.name")}
              </FieldLabel>
              <Input id="member-name" name="name" required autoComplete="off" />
            </Field>
            <Field>
              <FieldLabel htmlFor="member-phone">
                {t("manager.people.phone")}
              </FieldLabel>
              <Input
                id="member-phone"
                name="phone"
                type="tel"
                inputMode="tel"
                dir="ltr"
                placeholder="05xxxxxxxx"
                required
                autoComplete="off"
              />
              <FieldDescription>
                {t("manager.people.phoneHint")}
              </FieldDescription>
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending && <Spinner />}
              {t("manager.people.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

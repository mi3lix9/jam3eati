import { useState } from "react"
import { useRouter } from "@tanstack/react-router"
import { UserPlusIcon } from "lucide-react"
import { toast } from "sonner"

import { NumberField } from "@/components/stepper"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { useT } from "@/i18n"
import { errorMessage } from "@/lib/error-message"
import type { CircleDetail } from "@/server/manager/circles"
import { addMembership } from "@/server/manager/circles"

/**
 * Adds an existing account directly as an approved member. Its slots start
 * without a month; the slot board assigns them.
 */
export function AddMemberDialog({ detail }: { detail: CircleDetail }) {
  const t = useT()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [userId, setUserId] = useState("")
  const [shares, setShares] = useState("1")
  const [pending, setPending] = useState(false)

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!userId) return
    setPending(true)
    try {
      await addMembership({
        data: {
          circleId: detail.circle.id,
          userId,
          shares: Number(shares) || 1,
        },
      })
      toast.success(t("manager.members.added"))
      setUserId("")
      setShares("1")
      setOpen(false)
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
        <Button
          variant="outline"
          size="icon"
          className="size-10 shrink-0 rounded-full"
          aria-label={t("manager.members.add")}
        >
          <UserPlusIcon />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t("manager.members.add")}</DialogTitle>
            <DialogDescription>
              {t("manager.members.addDescription")}
            </DialogDescription>
          </DialogHeader>
          {detail.candidates.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("manager.members.noCandidates")}
            </p>
          ) : (
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="add-member-person">
                  {t("manager.members.person")}
                </FieldLabel>
                <Select value={userId} onValueChange={setUserId}>
                  <SelectTrigger
                    id="add-member-person"
                    className="h-11! w-full rounded-xl"
                  >
                    <SelectValue placeholder={t("manager.members.choose")} />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    {detail.candidates.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="min-h-10">
                        {c.name}
                        {c.phone && (
                          <span
                            dir="ltr"
                            className="text-muted-foreground tabular-nums"
                          >
                            {c.phone}
                          </span>
                        )}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="add-member-shares">
                  {t("manager.members.shareCount")}
                </FieldLabel>
                <NumberField
                  id="add-member-shares"
                  value={shares}
                  onChange={setShares}
                  min={1}
                  max={100}
                  decreaseLabel={t("manager.members.decrease")}
                  increaseLabel={t("manager.members.increase")}
                />
              </Field>
            </FieldGroup>
          )}
          <DialogFooter>
            <Button
              type="submit"
              className="h-11"
              disabled={pending || !userId || detail.candidates.length === 0}
            >
              {pending ? <Spinner /> : <UserPlusIcon />}
              {t("manager.members.add")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

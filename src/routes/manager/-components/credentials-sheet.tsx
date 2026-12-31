import { CopyIcon, MessageCircleIcon } from "lucide-react"
import { toast } from "sonner"

import { BottomSheet } from "@/components/bottom-sheet"
import { Button } from "@/components/ui/button"
import { useT } from "@/i18n"
import type { IssuedCredentials } from "@/server/manager/members"

/** wa.me needs an international number without "+"; local Saudi 05… → 9665…. */
function whatsappNumber(phone: string): string {
  const digits = phone
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, "")
  if (digits.startsWith("00")) return digits.slice(2)
  if (digits.startsWith("05") && digits.length === 10)
    return `966${digits.slice(1)}`
  return digits
}

/** Shows freshly issued credentials once, with copy + WhatsApp share. */
export function CredentialsSheet({
  credentials,
  onClose,
}: {
  credentials: IssuedCredentials | null
  onClose: () => void
}) {
  const t = useT()

  async function copy(text: string) {
    await navigator.clipboard.writeText(text)
    toast.success(t("manager.credentials.copied"))
  }

  const message = credentials
    ? t("manager.credentials.message", {
        name: credentials.name,
        url: `${window.location.origin}/login`,
        username: credentials.username,
        password: credentials.password,
      })
    : ""

  return (
    <BottomSheet
      open={credentials !== null}
      onClose={onClose}
      title={
        credentials &&
        t("manager.credentials.title", { name: credentials.name })
      }
      description={t("manager.credentials.hint")}
    >
      {credentials && (
        <>
          <dl className="grid gap-2">
            {(
              [
                ["manager.credentials.username", credentials.username],
                ["manager.credentials.password", credentials.password],
              ] as const
            ).map(([label, value]) => (
              <div
                key={label}
                className="flex items-center justify-between gap-2 rounded-lg border bg-muted/50 px-3 py-2"
              >
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{t(label)}</dt>
                  <dd dir="ltr" className="font-mono text-base font-medium">
                    {value}
                  </dd>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  aria-label={t("manager.credentials.copy")}
                  onClick={() => copy(value)}
                >
                  <CopyIcon />
                </Button>
              </div>
            ))}
          </dl>
          <pre className="rounded-lg border bg-muted/50 p-3 font-sans text-sm whitespace-pre-wrap">
            {message}
          </pre>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button
              variant="outline"
              className="h-12 rounded-xl"
              onClick={() => copy(message)}
            >
              <CopyIcon />
              {t("manager.credentials.copyMessage")}
            </Button>
            <Button className="h-12 rounded-xl" asChild>
              <a
                href={`https://wa.me/${whatsappNumber(credentials.phone)}?text=${encodeURIComponent(message)}`}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircleIcon />
                {t("manager.credentials.whatsapp")}
              </a>
            </Button>
          </div>
        </>
      )}
    </BottomSheet>
  )
}

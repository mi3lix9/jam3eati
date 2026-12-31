import { MessageCircleIcon, PhoneIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useT } from "@/i18n"
import { waNumber } from "@/lib/phone"

/** Call and WhatsApp, side by side. */
export function ContactButtons({ phone }: { phone: string | null }) {
  const t = useT()
  if (!phone) return null
  const wa = waNumber(phone)
  return (
    <div className="flex gap-2">
      <Button variant="outline" className="h-11 flex-1 rounded-xl" asChild>
        <a href={`tel:${phone}`}>
          <PhoneIcon />
          <span dir="ltr" className="tabular-nums">
            {phone}
          </span>
        </a>
      </Button>
      {wa && (
        <Button variant="outline" className="h-11 flex-1 rounded-xl" asChild>
          <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">
            <MessageCircleIcon />
            {t("manager.registrations.whatsapp")}
          </a>
        </Button>
      )}
    </div>
  )
}

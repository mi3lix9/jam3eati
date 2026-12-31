import { Link } from "@tanstack/react-router"
import { ArrowLeftIcon, ArrowRightIcon, InfoIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useLocale, useT } from "@/i18n"

export function CircleHeader({
  name,
  onInfo,
  children,
}: {
  name: string
  onInfo: () => void
  /** Status pill. */
  children?: React.ReactNode
}) {
  const t = useT()
  const BackIcon = useLocale() === "ar" ? ArrowRightIcon : ArrowLeftIcon
  return (
    <div className="flex items-center gap-2">
      <Button
        variant="outline"
        size="icon"
        className="size-11 shrink-0 rounded-xl"
        asChild
      >
        <Link to="/manager" aria-label={t("manager.circles.title")}>
          <BackIcon className="size-5" />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 text-xl leading-snug font-bold break-words">
        {name}
      </h1>
      {children}
      <Button
        variant="outline"
        size="icon"
        className="size-11 shrink-0 rounded-xl"
        aria-label={t("manager.info.open")}
        onClick={onInfo}
      >
        <InfoIcon className="size-5" />
      </Button>
    </div>
  )
}

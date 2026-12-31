import { useEffect, useState } from "react"
import { cn } from "cn"

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"

/**
 * A short task over the current page, opening from the bottom where thumbs
 * reach. Controlled: `open` false keeps the last content while it slides away.
 */
export function BottomSheet({
  open,
  onClose,
  title,
  description,
  children,
  className,
}: {
  open: boolean
  onClose: () => void
  title: React.ReactNode
  description?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  const [last, setLast] = useState({ title, description, children })
  useEffect(() => {
    if (open) setLast({ title, description, children })
  }, [open, title, description, children])
  const shown = open ? { title, description, children } : last
  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side="bottom"
        className={cn(
          "mx-auto max-h-[90svh] max-w-lg gap-4 overflow-y-auto overscroll-contain rounded-t-3xl px-4 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] *:shrink-0 sm:border-x",
          className
        )}
        {...(shown.description ? {} : { "aria-describedby": undefined })}
      >
        <div className="flex flex-col gap-0.5 pe-9">
          <SheetTitle className="text-lg font-bold">{shown.title}</SheetTitle>
          {shown.description && (
            <SheetDescription>{shown.description}</SheetDescription>
          )}
        </div>
        {shown.children}
      </SheetContent>
    </Sheet>
  )
}

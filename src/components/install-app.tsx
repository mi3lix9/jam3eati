import { useEffect, useState } from "react"
import { ShareIcon, XIcon } from "lucide-react"

import { BrandMark } from "@/components/brand"
import { Button } from "@/components/ui/button"
import { useT } from "@/i18n"
import { isTelegramMiniApp } from "@/lib/telegram-web-app"

/** Chrome/Edge/Android event; not in the DOM typings yet. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}

const DISMISSED_KEY = "jam3eati:install-dismissed"
/** After "dismiss", ask again a month later. */
const DISMISS_MS = 30 * 24 * 60 * 60 * 1000

/** Production only: in dev the worker would serve stale Vite modules. */
export function registerServiceWorker() {
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {})
  }
}

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true
  )
}

/** iPhone/iPad Safari has no install prompt; users add it from the Share menu. */
function isIos() {
  return (
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  )
}

function recentlyDismissed() {
  const at = Number(localStorage.getItem(DISMISSED_KEY))
  return at > 0 && Date.now() - at < DISMISS_MS
}

/**
 * "Install the app" card for signed-in pages. Shows the browser's install
 * prompt where there is one (Android, desktop Chrome/Edge), and the Share →
 * Add to Home Screen steps on iOS. Hidden once installed or dismissed.
 */
export function InstallBanner() {
  const t = useT()
  const [mode, setMode] = useState<"prompt" | "ios" | null>(null)
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(
    null
  )

  useEffect(() => {
    // Installing makes no sense inside Telegram's Mini App webview.
    if (isStandalone() || recentlyDismissed() || isTelegramMiniApp()) return
    if (isIos()) {
      setMode("ios")
      return
    }
    function onPrompt(event: Event) {
      event.preventDefault()
      setDeferred(event as BeforeInstallPromptEvent)
      setMode("prompt")
    }
    function onInstalled() {
      setMode(null)
    }
    window.addEventListener("beforeinstallprompt", onPrompt)
    window.addEventListener("appinstalled", onInstalled)
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt)
      window.removeEventListener("appinstalled", onInstalled)
    }
  }, [])

  if (!mode) return null

  function dismiss() {
    localStorage.setItem(DISMISSED_KEY, String(Date.now()))
    setMode(null)
  }

  /** The event can prompt once; the browser fires a new one when it's ready. */
  async function install() {
    if (!deferred) return
    await deferred.prompt()
    await deferred.userChoice
    setDeferred(null)
    setMode(null)
  }

  return (
    <div className="mb-5 flex items-start gap-3 rounded-2xl border bg-card p-3.5 shadow-xs">
      <BrandMark className="size-11 rounded-xl" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="leading-6 font-semibold">{t("install.title")}</p>
        {mode === "ios" ? (
          <p className="text-sm leading-6 text-muted-foreground">
            {t("install.ios.before")}{" "}
            <ShareIcon
              aria-label={t("install.ios.share")}
              className="inline size-4 align-[-2px] text-primary"
            />{" "}
            {t("install.ios.after")}
          </p>
        ) : (
          <>
            <p className="text-sm leading-6 text-muted-foreground">
              {t("install.description")}
            </p>
            <Button
              size="sm"
              className="mt-1.5 w-fit rounded-lg px-4"
              onClick={install}
            >
              {t("install.action")}
            </Button>
          </>
        )}
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="-me-1 -mt-1 size-8 shrink-0 text-muted-foreground"
        aria-label={t("install.dismiss")}
        onClick={dismiss}
      >
        <XIcon />
      </Button>
    </div>
  )
}

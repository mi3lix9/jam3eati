/**
 * Client-side access to the Telegram Mini App SDK
 * (https://core.telegram.org/bots/webapps#initializing-mini-apps). Only the
 * parts this app uses are typed. Browser-only: never call during SSR.
 */

export interface TelegramWebApp {
  /** Raw signed query string; "" outside Telegram. */
  initData: string
  initDataUnsafe: { user?: { id: number; language_code?: string } }
  platform: string
  ready: () => void
  expand: () => void
  close: () => void
  openLink: (url: string) => void
  openTelegramLink: (url: string) => void
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp }
  }
}

const SCRIPT_SRC = "https://telegram.org/js/telegram-web-app.js"

/** The Mini App SDK if this page runs inside Telegram, else null. */
export function telegramWebApp(): TelegramWebApp | null {
  if (typeof window === "undefined") return null
  const webApp = window.Telegram?.WebApp
  return webApp?.initData ? webApp : null
}

const SESSION_FLAG = "jam3eati:telegram-mini-app"

/** Remembers for this tab that it was opened as a Mini App (/tg). */
export function markTelegramMiniApp(): void {
  try {
    sessionStorage.setItem(SESSION_FLAG, "1")
  } catch {
    // Storage blocked: only cosmetic (install banner).
  }
}

/**
 * True inside Telegram's Mini App webview, also on pages reached after /tg
 * (where the SDK script isn't loaded).
 */
export function isTelegramMiniApp(): boolean {
  if (typeof window === "undefined") return false
  if (telegramWebApp() || "TelegramWebviewProxy" in window) return true
  try {
    return sessionStorage.getItem(SESSION_FLAG) === "1"
  } catch {
    return false
  }
}

let loading: Promise<TelegramWebApp | null> | null = null

/**
 * Loads telegram-web-app.js once and resolves with the SDK when the page is
 * opened as a Mini App (non-empty initData), or null otherwise.
 */
export function loadTelegramWebApp(): Promise<TelegramWebApp | null> {
  loading ??= new Promise((resolve) => {
    if (window.Telegram?.WebApp) {
      resolve(telegramWebApp())
      return
    }
    const script = document.createElement("script")
    script.src = SCRIPT_SRC
    script.async = true
    script.onload = () => resolve(telegramWebApp())
    script.onerror = () => resolve(null)
    document.head.appendChild(script)
  })
  return loading
}

/**
 * Opens a t.me link: inside the Mini App through Telegram, otherwise in a
 * new tab (Telegram's page hands off to the app). Returns false when the
 * browser blocked the new tab.
 */
export function openTelegramLink(url: string): boolean {
  const webApp = telegramWebApp()
  if (webApp) {
    webApp.openTelegramLink(url)
    return true
  }
  // Not the "noopener" feature: with it window.open always returns null.
  const opened = window.open(url, "_blank")
  if (!opened) return false
  opened.opener = null
  return true
}

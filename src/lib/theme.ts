import { useSyncExternalStore } from "react"

/**
 * Light/dark mode without a provider: an inline script (themeScript, run
 * before first paint) puts `.dark` on <html> from localStorage "theme" or the
 * system preference; toggling stores the explicit choice.
 */
export type Theme = "light" | "dark"

const STORAGE_KEY = "theme"

export const themeScript = `(function(){try{var t=localStorage.getItem("${STORAGE_KEY}");var d=t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.classList.toggle("dark",d)}catch(e){}})()`

const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function current(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light"
}

export function setTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark")
  try {
    localStorage.setItem(STORAGE_KEY, theme)
  } catch {
    // Private mode: the choice just isn't remembered.
  }
  for (const listener of listeners) listener()
}

/** Current theme; "light" during SSR. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, current, () => "light")
}

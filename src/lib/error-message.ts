import { isMessageKey } from "@/i18n"
import type { Translate } from "@/i18n"

/**
 * Server functions throw `new Error(code)` (e.g. "month_full", "forbidden",
 * "invalid_file"). Renders the matching `error.<code>` message, falling back
 * to the generic one for unknown codes.
 */
export function errorMessage(t: Translate, error: unknown): string {
  const key = `error.${error instanceof Error ? error.message : ""}`
  return isMessageKey(key) ? t(key) : t("common.error")
}

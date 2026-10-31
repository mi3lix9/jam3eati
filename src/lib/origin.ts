import { createServerFn } from "@tanstack/react-start"
import { getRequestUrl } from "@tanstack/react-start/server"

/**
 * Public base URL ("https://jam3eati.example.com") for share links and
 * absolute og:image URLs: BETTER_AUTH_URL, else the request's own origin.
 */
export const getAppOrigin = createServerFn({ method: "GET" }).handler(
  (): string => {
    const configured = process.env.BETTER_AUTH_URL?.replace(/\/+$/, "")
    return configured || getRequestUrl().origin
  }
)

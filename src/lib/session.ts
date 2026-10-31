import { createServerFn } from "@tanstack/react-start"
import { getRequestHeaders } from "@tanstack/react-start/server"

import { auth } from "@/lib/auth"

export interface SessionUser {
  id: string
  name: string
  username: string | null
  /** "admin" = the manager; everyone else is a member. */
  role: "admin" | "member"
}

/** Current user or null; use in route `beforeLoad`. */
export const getSession = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ user: SessionUser } | null> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    if (!session) return null
    return {
      user: {
        id: session.user.id,
        name: session.user.name,
        username: session.user.username ?? null,
        role: session.user.role === "admin" ? "admin" : "member",
      },
    }
  }
)

import { getRequestHeaders } from "@tanstack/react-start/server"

import { auth } from "@/lib/auth"

/**
 * Call at the top of every server function handler / server route.
 * Throws "unauthorized" without a session, "forbidden" for a member when
 * `role: "admin"` (manager) is required.
 */
export async function requireUser(options?: { role?: "admin" }) {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  if (!session) throw new Error("unauthorized")
  if (options?.role === "admin" && session.user.role !== "admin") {
    throw new Error("forbidden")
  }
  return session
}

import { createFileRoute } from "@tanstack/react-router"
import { sql } from "drizzle-orm"

import { db } from "@/db"
import { telegramEnabled } from "@/server/telegram/api"
import { getWhatsAppStatus } from "@/server/whatsapp/openwa"

/**
 * GET /api/health — liveness for the Docker HEALTHCHECK: 200 when the
 * database answers, 503 otherwise.
 *
 * GET /api/health?deep=1 — also reports the messaging integrations (never
 * affects the status code, never includes secrets or phone numbers):
 * WhatsApp gateway reachability and session state, whether Telegram is set up.
 */
export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        let database: "up" | "down" = "up"
        try {
          await db.run(sql`select 1`)
        } catch (error) {
          console.error("health: database check failed", error)
          database = "down"
        }
        const body: Record<string, unknown> = {
          status: database === "up" ? "ok" : "error",
          database,
        }
        if (URL.parse(request.url)?.searchParams.has("deep")) {
          const wa = await getWhatsAppStatus()
          body.whatsapp = {
            configured: wa.configured,
            reachable: wa.reachable,
            session: wa.session,
            ok: wa.session === "ready",
          }
          body.telegram = { configured: telegramEnabled() }
        }
        return Response.json(body, {
          status: database === "up" ? 200 : 503,
          headers: { "cache-control": "no-store" },
        })
      },
    },
  },
})

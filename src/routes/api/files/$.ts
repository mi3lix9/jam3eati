import { createFileRoute } from "@tanstack/react-router"
import { and, eq, or } from "drizzle-orm"

import { db } from "@/db"
import { membership, payment, payout, share } from "@/db/schema"
import { auth } from "@/lib/auth"
import { readUpload } from "@/server/uploads"

/**
 * GET /api/files/<relative path>. Managers see every file; a member only
 * sees receipts they submitted and payout proofs for their own shares.
 */
export const Route = createFileRoute("/api/files/$")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const session = await auth.api.getSession({ headers: request.headers })
        if (!session) return new Response("unauthorized", { status: 401 })
        const relative = params._splat ?? ""

        if (session.user.role !== "admin") {
          const owned = await db
            .select({ id: membership.id })
            .from(membership)
            .leftJoin(payment, eq(payment.membershipId, membership.id))
            .leftJoin(share, eq(share.membershipId, membership.id))
            .leftJoin(payout, eq(payout.shareId, share.id))
            .where(
              and(
                eq(membership.userId, session.user.id),
                or(
                  eq(payment.receiptPath, relative),
                  eq(payout.proofPath, relative)
                )
              )
            )
            .limit(1)
          if (owned.length === 0)
            return new Response("not found", { status: 404 })
        }

        try {
          const { body, contentType } = await readUpload(relative)
          return new Response(new Uint8Array(body), {
            headers: {
              "content-type": contentType,
              "cache-control": "private, max-age=3600",
            },
          })
        } catch {
          return new Response("not found", { status: 404 })
        }
      },
    },
  },
})

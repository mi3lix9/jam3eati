import { createFileRoute, redirect } from "@tanstack/react-router"
import { z } from "zod"

/**
 * Receipts are reviewed on the home and circle pages. Messages sent before
 * that still link here.
 */
export const Route = createFileRoute("/manager/payments")({
  validateSearch: z.object({ circleId: z.string().optional() }),
  beforeLoad: ({ search }) => {
    throw search.circleId
      ? redirect({
          to: "/manager/circles/$circleId",
          params: { circleId: search.circleId },
        })
      : redirect({ to: "/manager" })
  },
})

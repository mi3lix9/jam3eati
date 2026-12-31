import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { Skeleton } from "@/components/ui/skeleton"
import { getAppOrigin } from "@/lib/origin"
import { getCircle, listRegistrations } from "@/server/manager/circles"
import { listCirclePayments } from "@/server/manager/payments"

import { ActiveCircle } from "../-components/active-circle"
import { DraftCircle } from "../-components/draft-circle"

export const Route = createFileRoute("/manager/circles/$circleId")({
  // Links from notifications and other pages open the receipt or member.
  validateSearch: z.object({
    receipt: z.string().optional(),
    member: z.string().optional(),
  }),
  loader: async ({ params }) => {
    const data = { circleId: params.circleId }
    const [detail, registrations, payments, origin] = await Promise.all([
      getCircle({ data }),
      listRegistrations({ data }),
      listCirclePayments({ data }),
      getAppOrigin(),
    ])
    return { detail, registrations, payments, origin }
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData
          ? `${loaderData.detail.circle.name} · جمعيتي`
          : "جمعيتي",
      },
    ],
  }),
  component: CirclePage,
  pendingComponent: CircleSkeleton,
})

function CircleSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <Skeleton className="h-11 w-2/3 rounded-xl" />
      <div className="grid gap-3 md:grid-cols-2">
        <Skeleton className="h-112 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    </div>
  )
}

/** Everything about one circle lives here, whatever its stage. */
function CirclePage() {
  const { detail, registrations, payments, origin } = Route.useLoaderData()
  const search = Route.useSearch()
  // Page state (month, open sheet) starts over for another circle or link.
  const key = [detail.circle.id, search.receipt, search.member].join()
  return detail.circle.status === "draft" ? (
    <DraftCircle
      key={key}
      detail={detail}
      registrations={registrations}
      origin={origin}
      initial={search}
    />
  ) : (
    <ActiveCircle
      key={key}
      detail={detail}
      payments={payments}
      initial={search}
    />
  )
}

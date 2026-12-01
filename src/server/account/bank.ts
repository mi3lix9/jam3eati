import { createServerFn } from "@tanstack/react-start"
import { eq } from "drizzle-orm"
import { z } from "zod"

import { db } from "@/db"
import { bankAccount } from "@/db/schema"
import { DomainError, normalizeIban } from "@/server/domain"
import { requireUser } from "@/server/guard"
import { ibansFor } from "@/server/iban"

export const getMyIban = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ iban: string | null }> => {
    const session = await requireUser()
    const ibans = await ibansFor([session.user.id])
    return { iban: ibans.get(session.user.id) ?? null }
  }
)

/** Empty string removes the IBAN. Errors: invalid_iban. */
export const updateMyIban = createServerFn({ method: "POST" })
  .validator(z.object({ iban: z.string().max(64) }))
  .handler(async ({ data }): Promise<{ iban: string | null }> => {
    const session = await requireUser()
    const userId = session.user.id
    if (data.iban.trim() === "") {
      await db.delete(bankAccount).where(eq(bankAccount.userId, userId))
      return { iban: null }
    }
    let iban: string
    try {
      iban = normalizeIban(data.iban)
    } catch (error) {
      if (error instanceof DomainError) throw new Error("invalid_iban")
      throw error
    }
    const updatedAt = new Date()
    await db
      .insert(bankAccount)
      .values({ userId, iban, updatedAt })
      .onConflictDoUpdate({
        target: bankAccount.userId,
        set: { iban, updatedAt },
      })
    return { iban }
  })

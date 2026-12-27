import { createServerFn } from "@tanstack/react-start"
import { eq } from "drizzle-orm"
import { z } from "zod"

import { db } from "@/db"
import { bankAccount } from "@/db/schema"
import type { BankAccount } from "@/lib/saudi-banks"
import { DomainError, normalizeIban } from "@/server/domain"
import { requireUser } from "@/server/guard"
import { bankAccountsFor } from "@/server/iban"

export const getMyBankAccount = createServerFn({ method: "GET" }).handler(
  async (): Promise<BankAccount | null> => {
    const session = await requireUser()
    const accounts = await bankAccountsFor([session.user.id])
    return accounts.get(session.user.id) ?? null
  }
)

/**
 * Empty IBAN removes the account; empty bank name means "detect it from the
 * IBAN". Errors: invalid_iban.
 */
export const updateMyBankAccount = createServerFn({ method: "POST" })
  .validator(
    z.object({
      iban: z.string().max(64),
      bankName: z.string().max(60),
    })
  )
  .handler(async ({ data }): Promise<BankAccount | null> => {
    const session = await requireUser()
    const userId = session.user.id
    if (data.iban.trim() === "") {
      await db.delete(bankAccount).where(eq(bankAccount.userId, userId))
      return null
    }
    let iban: string
    try {
      iban = normalizeIban(data.iban)
    } catch (error) {
      if (error instanceof DomainError) throw new Error("invalid_iban")
      throw error
    }
    // One line: it goes into a "Bank: ..." line of the reminders.
    const bankName = data.bankName.replace(/\s+/g, " ").trim() || null
    const updatedAt = new Date()
    await db
      .insert(bankAccount)
      .values({ userId, iban, bankName, updatedAt })
      .onConflictDoUpdate({
        target: bankAccount.userId,
        set: { iban, bankName, updatedAt },
      })
    return { iban, bankName }
  })

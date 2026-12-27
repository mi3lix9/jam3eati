import { inArray } from "drizzle-orm"

import { db } from "@/db"
import { bankAccount } from "@/db/schema"
import type { BankAccount } from "@/lib/saudi-banks"

/** Bank account per user id, for the users that set an IBAN. */
export async function bankAccountsFor(
  userIds: string[]
): Promise<Map<string, BankAccount>> {
  if (userIds.length === 0) return new Map()
  const rows = await db
    .select({
      userId: bankAccount.userId,
      iban: bankAccount.iban,
      bankName: bankAccount.bankName,
    })
    .from(bankAccount)
    .where(inArray(bankAccount.userId, userIds))
  return new Map(rows.map(({ userId, ...account }) => [userId, account]))
}

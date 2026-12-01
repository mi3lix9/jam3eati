import { inArray } from "drizzle-orm"

import { db } from "@/db"
import { bankAccount } from "@/db/schema"

/** IBAN per user id, for the users that set one. */
export async function ibansFor(
  userIds: string[]
): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map()
  const rows = await db
    .select({ userId: bankAccount.userId, iban: bankAccount.iban })
    .from(bankAccount)
    .where(inArray(bankAccount.userId, userIds))
  return new Map(rows.map((r) => [r.userId, r.iban]))
}

/**
 * Applies pending migrations, then creates the manager account from env
 * (MANAGER_USERNAME, MANAGER_PASSWORD, MANAGER_NAME) if no manager exists.
 * Run on every container start: `bun scripts/migrate.ts`.
 */
import { mkdirSync } from "node:fs"
import { eq } from "drizzle-orm"
import { migrate } from "drizzle-orm/libsql/migrator"

import { db } from "@/db"
import { user } from "@/db/schema"
import { auth } from "@/lib/auth"
import { normalizeSaudiPhone } from "@/server/domain"
import { memberEmail } from "@/server/identity"

mkdirSync(process.env.UPLOAD_DIR ?? "./data/uploads", { recursive: true })

await migrate(db, { migrationsFolder: "./drizzle" })
console.log("migrations applied")

const existing = await db.query.user.findFirst({
  where: eq(user.role, "admin"),
})
/** The manager signs in like everyone else: with a phone number (05XXXXXXXX). */
function managerUsername(): string | undefined {
  const raw = process.env.MANAGER_USERNAME
  if (!raw) return undefined
  try {
    return normalizeSaudiPhone(raw)
  } catch {
    console.error(
      `MANAGER_USERNAME must be a Saudi mobile number like 05XXXXXXXX, got "${raw}"`
    )
    process.exit(1)
  }
}

const username = managerUsername()
const password = process.env.MANAGER_PASSWORD

if (existing) {
  console.log(`manager exists: ${existing.username}`)
} else if (!username || !password) {
  console.warn(
    "no manager account yet: set MANAGER_USERNAME and MANAGER_PASSWORD and restart"
  )
} else {
  const created = await auth.api.createUser({
    body: {
      email: memberEmail(username),
      password,
      name: process.env.MANAGER_NAME ?? username,
      role: "admin",
      data: { username, displayUsername: username },
    },
  })
  console.log(`manager created: ${created.user.id}`)
}

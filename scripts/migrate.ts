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
import { memberEmail } from "@/server/identity"

mkdirSync(process.env.UPLOAD_DIR ?? "./data/uploads", { recursive: true })

await migrate(db, { migrationsFolder: "./drizzle" })
console.log("migrations applied")

const existing = await db.query.user.findFirst({
  where: eq(user.role, "admin"),
})
const username = process.env.MANAGER_USERNAME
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
      data: { username: username.toLowerCase(), displayUsername: username },
    },
  })
  console.log(`manager created: ${created.user.id}`)
}

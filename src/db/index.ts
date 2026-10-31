import { mkdirSync } from "node:fs"
import path from "node:path"
import { createClient } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"

import * as schema from "./schema"

const url = process.env.DATABASE_URL ?? "file:./data/jam3eati.db"

// SQLite cannot create missing parent directories (fresh checkout, empty volume).
if (url.startsWith("file:")) {
  mkdirSync(path.dirname(url.slice("file:".length)), { recursive: true })
}

const client = createClient({ url })

export const db = drizzle(client, { schema })
export type DB = typeof db

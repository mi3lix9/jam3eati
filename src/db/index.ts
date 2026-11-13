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

// The web app and the worker container open the same file: wait up to 5 s for
// the other's write lock instead of failing at once with SQLITE_BUSY, and use
// WAL so readers never block the writer (persisted in the file once set).
const client = createClient({ url, timeout: 5_000 })
if (url.startsWith("file:")) {
  client.execute("PRAGMA journal_mode = WAL").catch((error: unknown) => {
    console.error("could not enable WAL", error)
  })
}

export const db = drizzle(client, { schema })
export type DB = typeof db

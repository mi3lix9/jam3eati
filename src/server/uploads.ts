import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR ?? "./data/uploads")
const MAX_BYTES = 10 * 1024 * 1024

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "application/pdf": "pdf",
}

/**
 * Stores an uploaded receipt/proof under UPLOAD_DIR/<folder>/ and returns the
 * relative path to persist (e.g. "receipts/<uuid>.jpg").
 * Throws "invalid_file" for unsupported types or files over 10 MB.
 */
export async function saveUpload(
  file: File,
  folder: "receipts" | "payouts"
): Promise<string> {
  const ext = EXTENSIONS[file.type]
  if (!ext || file.size === 0 || file.size > MAX_BYTES) {
    throw new Error("invalid_file")
  }
  const relative = `${folder}/${crypto.randomUUID()}.${ext}`
  await mkdir(path.join(UPLOAD_DIR, folder), { recursive: true })
  await writeFile(
    path.join(UPLOAD_DIR, relative),
    Buffer.from(await file.arrayBuffer())
  )
  return relative
}

/** Reads a stored upload; rejects paths escaping UPLOAD_DIR. */
export async function readUpload(
  relative: string
): Promise<{ body: Buffer; contentType: string }> {
  const absolute = path.resolve(UPLOAD_DIR, relative)
  if (!absolute.startsWith(UPLOAD_DIR + path.sep)) throw new Error("not_found")
  const ext = path.extname(absolute).slice(1)
  const contentType =
    Object.entries(EXTENSIONS).find(([, e]) => e === ext)?.[0] ??
    "application/octet-stream"
  return { body: await readFile(absolute), contentType }
}

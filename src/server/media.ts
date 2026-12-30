import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import sharp from "sharp"
import { randomToken } from "./crypto"
import { db } from "./db"
import { env } from "./env"
import { UserError } from "./errors"

const MAX_BYTES = 5 * 1024 * 1024

/** Decodes and re-encodes every upload. What lands on disk is always a clean WebP, whatever the file claimed to be. */
export async function saveImage(file: File, ownerId: string): Promise<{ url: string }> {
  if (file.size > MAX_BYTES) throw new UserError("That photo is larger than 5 MB. Choose a smaller one.")
  const input = Buffer.from(await file.arrayBuffer())
  let output
  try {
    output = await sharp(input, { limitInputPixels: 50_000_000 }).rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true })
  } catch {
    throw new UserError("That file is not a photo we can read. Use a JPG, PNG or WebP.")
  }
  const now = new Date()
  const relative = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomToken().slice(0, 20)}.webp`
  const target = path.join(env.uploadDir, relative)
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, output.data)
  await db.mediaAsset.create({ data: { path: relative, name: file.name.slice(0, 120), size: output.info.size, width: output.info.width, height: output.info.height, ownerId } })
  return { url: `/media/${relative}` }
}

const NAME = /^\d{4}\/\d{2}\/[\w-]{10,40}\.webp$/
export const readImage = async (relative: string) => (NAME.test(relative) ? readFile(path.join(env.uploadDir, relative)).catch(() => null) : null)

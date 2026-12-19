import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { refuseUnlessLocalDev } from "@/app/api/canvas-local-only"

export const runtime = "nodejs"

// Canvas editor export, images: canvas-changes/assets/<id>-<name> in this
// app, next to the change list that points at them. Like the change list,
// `next dev` only and from this machine only; the name is checked against
// the editor's own pattern and the body must be an image.

const DIR = path.join("canvas-changes", "assets")
const MAX_BYTES = 10_000_000
const NAME = /^[a-z0-9]{4,16}-[\w.-]{1,80}$/

export async function POST(request: Request) {
  const refused = refuseUnlessLocalDev(request)
  if (refused) return refused

  const name = new URL(request.url).searchParams.get("name") ?? ""
  const type = request.headers.get("content-type") ?? ""
  if (!NAME.test(name) || name.includes("..") || !type.startsWith("image/")) {
    return Response.json({ error: "Not an image asset" }, { status: 400 })
  }
  const body = Buffer.from(await request.arrayBuffer())
  if (!body.length || body.length > MAX_BYTES) {
    return Response.json({ error: "Empty or too large" }, { status: 400 })
  }

  await mkdir(path.join(process.cwd(), DIR), { recursive: true })
  await writeFile(path.join(process.cwd(), DIR, name), body)
  return Response.json({ path: `${DIR}/${name}` })
}

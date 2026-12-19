import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { refuseUnlessLocalDev } from "@/app/api/canvas-local-only"

export const runtime = "nodejs"

// Canvas editor export → canvas-changes/<timestamp>.md in this app, for
// Claude to read and apply. `next dev` only, from this machine only: the dev
// server also listens on the network. The file name is generated here; the
// body is only ever written as text.

const DIR = "canvas-changes"
const MAX_BYTES = 200_000

export async function POST(request: Request) {
  const refused = refuseUnlessLocalDev(request)
  if (refused) return refused

  const body = await request.text()
  if (!body.trim() || body.length > MAX_BYTES) {
    return Response.json(
      { error: "Nothing to save, or too large" },
      { status: 400 }
    )
  }

  // Local time, matching the heading inside: 2026-11-02-13-16-31.
  const stamp = new Date().toLocaleString("sv-SE").replace(/[ :]/g, "-")
  const file = path.join(DIR, `${stamp}.md`)
  await mkdir(path.join(process.cwd(), DIR), { recursive: true })
  await writeFile(path.join(process.cwd(), file), body, "utf8")
  return Response.json({ path: file })
}

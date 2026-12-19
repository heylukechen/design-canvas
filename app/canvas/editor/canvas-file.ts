// A whole canvas as one file, to share it: everything /canvas keeps in this
// browser — layout, edits, placed elements and their image files,
// references and their Figma clipboards, notes — as JSON. Download canvas
// writes one; Open canvas file… replaces this browser's canvas with one and
// reloads, so every store reads (and checks) it the usual way: nothing in
// the file is trusted beyond what those readers accept.

import { pages } from "../pages-store"
import { CANVAS_KEYS, figmaRawKey } from "../storage-keys"
import { images } from "./images-store"
import { imports } from "./imports-store"
import { fillImages } from "./shapes-store"

const FORMAT = "design-canvas"
const VERSION = 1
const MAX_FILE = 60_000_000
const ID = /^[a-z0-9]{4,16}$/

type CanvasFile = {
  format: typeof FORMAT
  v: number
  savedAt: string
  /** Each store's saved document, by key name (CANVAS_KEYS). */
  stores: Partial<Record<keyof typeof CANVAS_KEYS, unknown>>
  /** Image files, as data URLs, by image id. */
  files: Record<string, string>
  /** Figma clipboards, by reference id. */
  figma: Record<string, string>
}

const readStored = (key: string) => {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "null")
  } catch {
    return null
  }
}

const asDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })

/** Download this browser's canvas as a .json file. */
export async function downloadCanvas() {
  const stores: CanvasFile["stores"] = {}
  for (const [name, key] of Object.entries(CANVAS_KEYS)) {
    // The tool state (open panel, rulers) is this person's, not the canvas.
    if (name === "tools") continue
    const doc = readStored(key)
    if (doc !== null) stores[name as keyof typeof CANVAS_KEYS] = doc
  }
  const files: CanvasFile["files"] = {}
  // Image layers' files, and the pictures shapes use as fills.
  const fileIds = new Set([
    ...images.list.map((img) => img.id),
    ...fillImages().map((f) => f.file),
  ])
  for (const id of fileIds) {
    const blob = await images.blobOf(id)
    if (blob) files[id] = await asDataUrl(blob)
  }
  const figma: CanvasFile["figma"] = {}
  for (const ref of imports.list) {
    const raw = window.localStorage.getItem(figmaRawKey(ref.id))
    if (raw) figma[ref.id] = raw
  }
  const file: CanvasFile = {
    format: FORMAT,
    v: VERSION,
    savedAt: new Date().toISOString(),
    stores,
    files,
    figma,
  }
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(file)], { type: "application/json" })
  )
  const a = document.createElement("a")
  a.href = url
  const page = pages.current.name.replace(/[^\w-]+/g, "-").slice(0, 30)
  a.download = `canvas-${page}-${file.savedAt.slice(0, 16).replace(/[:T]/g, "-")}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Replace this browser's canvas with a downloaded one, then reload. Returns
 * a reason when the file isn't a canvas file (nothing is changed then).
 */
export async function openCanvasFile(file: File): Promise<string | null> {
  if (file.size > MAX_FILE) return "That file is too big to be a canvas file."
  let doc: CanvasFile
  try {
    doc = JSON.parse(await file.text())
  } catch {
    return "That file isn't a canvas file (it isn't JSON)."
  }
  if (
    doc?.format !== FORMAT ||
    doc.v !== VERSION ||
    typeof doc.stores !== "object"
  )
    return "That file isn't a canvas file from this editor."

  // Image files first: a list that points at files that didn't load would
  // show empty frames.
  for (const [id, url] of Object.entries(doc.files ?? {})) {
    if (
      !ID.test(id) ||
      typeof url !== "string" ||
      !url.startsWith("data:image/")
    )
      continue
    const blob = await (await fetch(url)).blob()
    await images.putFile(id, blob)
  }
  try {
    for (const [name, key] of Object.entries(CANVAS_KEYS)) {
      if (name === "tools") continue
      const value = doc.stores[name as keyof typeof CANVAS_KEYS]
      if (value === undefined) window.localStorage.removeItem(key)
      else window.localStorage.setItem(key, JSON.stringify(value))
    }
    for (const [id, raw] of Object.entries(doc.figma ?? {}))
      if (ID.test(id) && typeof raw === "string")
        window.localStorage.setItem(figmaRawKey(id), raw)
  } catch {
    // Reload anyway: whatever did save is read and checked as usual.
    window.location.reload()
    return "This browser's storage is full — part of the canvas may be missing."
  }
  window.location.reload()
  return null
}

// Things brought into the canvas from elsewhere, waiting to become live cards:
// copied card elements, and Figma frames pasted as links or decoded from the
// clipboard. Each shows on the canvas as a reference — a
// frozen snapshot of the element, or the frame's link — and the export asks
// Claude to turn it into a real canvas card built from the design system.
//
// Kept in localStorage, so another tab of the app sees them too. Snapshots are HTML this app rendered, cleaned on capture
// and again before showing (see sanitizeSnapshot).

import { type Nest, readItem, readNest } from "./nest"
import { newId, PlacedStore } from "./placed-store"
import { CANVAS_KEYS, figmaRawKey } from "../storage-keys"

/**
 * Where a reference sits, as any canvas-made element: on a card (`item`),
 * in a frame or group (`parent`), or loose on the canvas. One that has just
 * arrived has no x / y yet; the layer puts it beside the cards.
 */
export type ImportBase = Nest & {
  id: string
  at: number
  x?: number
  y?: number
  item?: string | null
}
export type DomImport = ImportBase & {
  kind: "dom"
  route: string
  src: string
  layer: string
  text: string
  w: number
  h: number
  html: string
  /** Pasted from Figma (route "Figma"): the file it came from, if known. */
  fileKey?: string
  /** The Figma reader version that built it (FIGMA_READER). */
  reader?: number
}
export type FigmaImport = ImportBase & {
  kind: "figma"
  url: string
  name: string
  nodeId: string | null
}
export type CanvasImport = DomImport | FigmaImport

const KEY = CANVAS_KEYS.imports
const VERSION = 1
const MAX = 30
export const MAX_SNAPSHOT = 250_000
const MAX_HTML = MAX_SNAPSHOT
const LIMIT = 1_000_000

export const importSrc = (id: string) => `canvas-import/${id}.tsx:1:1`
export const isImportSrc = (src: string) => src.startsWith("canvas-import/")

// Each element inside a sent snapshot keeps its source line, under the
// reference's id so edits stay on that reference: canvas-import/<id>/<src>.
const INNER = /^canvas-import\/([a-z0-9]{4,16})\/([\w./-]+\.tsx:\d+:\d+)$/
export const innerSrc = (id: string, src: string) =>
  `canvas-import/${id}/${src}`
/** The reference id and the original source line of a snapshot element. */
export function parseInnerSrc(src: string) {
  const m = INNER.exec(src)
  return m ? { id: m[1], src: m[2] } : null
}
// Layer names: component names, or a Figma layer's name as typed.
// A Figma layer's kind (figma-paste.ts kindOf), for the Layers panel.
const KINDS = /^(instance|component|text|group|ellipse|rect|vector|frame)$/
const LAYER = /^[^<>"\u0000-\u001f]{1,60}$/

const FIGMA =
  /^https:\/\/(www\.)?figma\.com\/(design|file|proto)\/[A-Za-z0-9]+(\/[^?#\s]*)?(\?[^#\s]*)?$/

/** A Figma frame link, or null: its name from the URL and node id. */
export function parseFigmaUrl(text: string) {
  const url = text.trim()
  if (url.length > 2000 || !FIGMA.test(url)) return null
  const u = new URL(url)
  const slug = u.pathname.split("/")[3] ?? ""
  const name =
    decodeURIComponent(slug).replace(/[-_]+/g, " ").trim() || "Figma frame"
  return {
    url,
    name: name.slice(0, 120),
    nodeId: u.searchParams.get("node-id"),
  }
}

function read(v: unknown): CanvasImport | null {
  const t = v as Record<string, unknown> | null
  if (
    !t ||
    typeof t.id !== "string" ||
    !/^[a-z0-9]{4,16}$/.test(t.id) ||
    typeof t.at !== "number"
  )
    return null
  const pos = (n: unknown) =>
    n === undefined ||
    (typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= LIMIT)
  if (!pos(t.x) || !pos(t.y)) return null
  // Where it sits: checked like every other placed element's.
  const nest = readNest(t)
  const item = t.item === undefined ? null : readItem(t.item)
  if (!nest || item === undefined) return null
  const str = (v: unknown, max: number) =>
    typeof v === "string" && v.length <= max
  if (t.kind === "figma") {
    const parsed = typeof t.url === "string" ? parseFigmaUrl(t.url) : null
    return parsed
      ? {
          id: t.id,
          at: t.at,
          x: t.x as number,
          y: t.y as number,
          ...nest,
          ...(item ? { item } : {}),
          kind: "figma",
          ...parsed,
        }
      : null
  }
  if (t.kind === "dom") {
    if (
      !str(t.route, 300) ||
      !str(t.src, 300) ||
      !str(t.layer, 80) ||
      !str(t.text, 300) ||
      !str(t.html, MAX_HTML)
    ) {
      return null
    }
    if (!/^[\w./-]+\.tsx:\d+:\d+$/.test(t.src as string)) return null
    if (
      t.fileKey !== undefined &&
      !/^[A-Za-z0-9]{1,64}$/.test(String(t.fileKey))
    )
      return null
    if (
      t.reader !== undefined &&
      !(Number.isInteger(t.reader) && (t.reader as number) > 0)
    )
      return null
    if (
      ![t.w, t.h].every(
        (n) =>
          typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 10_000
      )
    )
      return null
    return t as unknown as DomImport
  }
  return null
}

export function loadImports(): CanvasImport[] {
  try {
    const doc = JSON.parse(window.localStorage.getItem(KEY) ?? "null")
    if (doc?.v !== VERSION || !Array.isArray(doc.list)) return []
    return doc.list.slice(0, MAX).map(read).filter(Boolean) as CanvasImport[]
  } catch {
    return []
  }
}

/**
 * Write the list from outside the store; false when it's over
 * the limit or storage is full — the caller says so, nothing is dropped.
 */
export function saveImports(list: CanvasImport[]) {
  if (list.length > MAX) return false
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ v: VERSION, list }))
    return true
  } catch {
    return false // full or unavailable
  }
}

export const newImportId = newId

/**
 * The references on /canvas. A pick sent from another tab arrives through
 * the storage event; layers subscribe like any placed store.
 */
class ImportsStore extends PlacedStore<CanvasImport> {
  constructor() {
    super({ key: KEY, version: VERSION, max: MAX, read, noun: "references" })
    if (typeof window === "undefined") return
    window.addEventListener("storage", (e) => {
      if (e.key !== KEY) return
      this.list = this.load()
      this.emit(false)
    })
  }

  /** Where new references go (the free column, canvas-imports.tsx). */
  place(placements: Map<string, { x: number; y: number }>) {
    this.list = this.list.map((t) =>
      placements.has(t.id) ? { ...t, ...placements.get(t.id) } : t
    )
    this.emit(true)
  }

  /** Swap in a rebuilt snapshot (a newer Figma reader), keeping its place. */
  rebuild(id: string, patch: Partial<DomImport>) {
    this.list = this.list.map((t) =>
      t.id === id && t.kind === "dom" ? { ...t, ...patch } : t
    )
    this.emit(true)
  }
}

export const imports = new ImportsStore()

// Raw-text and foreign-content elements (noscript, template, math, SVG's
// foreignObject…) go too: they parse differently once the cleaned markup is
// shown in a page with scripting on, which is how markup hidden in an
// attribute can turn back into live elements.
const BLOCKED =
  "script, style, iframe, object, embed, link, meta, base, form, input, textarea, select, button, noscript, template, noembed, noframes, xmp, plaintext, title, math, foreignObject"

/**
 * Keep a snapshot inert: no scripts, frames, forms or inputs (buttons become
 * spans), no event handlers, no links, no ids that could clash — only style,
 * class, SVG geometry, image sources and the editor's own tags (a source line
 * under canvas-import/, a layer name) survive.
 * Runs on capture and again before the canvas shows one.
 */
export function sanitizeSnapshot(html: string) {
  const doc = new DOMParser().parseFromString(
    `<body>${html}</body>`,
    "text/html"
  )
  for (const el of doc.body.querySelectorAll(BLOCKED)) {
    if (
      el.tagName === "BUTTON" ||
      el.tagName === "INPUT" ||
      el.tagName === "TEXTAREA" ||
      el.tagName === "SELECT"
    ) {
      const span = doc.createElement("span")
      for (const name of ["style", "class", "data-src", "data-layer"]) {
        const v = el.getAttribute(name)
        if (v !== null) span.setAttribute(name, v)
      }
      if (el.tagName === "BUTTON") span.append(...el.childNodes)
      else
        span.textContent =
          (el as HTMLInputElement).value ?? el.getAttribute("value") ?? ""
      el.replaceWith(span)
    } else el.remove()
  }
  for (const el of doc.body.querySelectorAll("*")) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase()
      const value = attr.value.trim().toLowerCase()
      const keep =
        name === "style" ||
        name === "class" ||
        name === "width" ||
        name === "height" ||
        name === "viewbox" ||
        name === "d" ||
        name === "fill" ||
        name === "stroke" ||
        name === "stroke-width" ||
        name === "stroke-linecap" ||
        name === "stroke-linejoin" ||
        name === "fill-rule" ||
        (name === "overflow" && el.tagName.toLowerCase() === "svg") ||
        name === "cx" ||
        name === "cy" ||
        name === "r" ||
        name === "x" ||
        name === "y" ||
        name === "points" ||
        name === "xmlns" ||
        name === "role" ||
        name === "alt" ||
        (name === "data-src" && INNER.test(attr.value)) ||
        (name === "data-layer" && LAYER.test(attr.value)) ||
        (name === "data-kind" && KINDS.test(attr.value)) ||
        // Pictures keep their source; links lose theirs, so nothing navigates.
        (name === "src" &&
          el.tagName === "IMG" &&
          /^(https?:|blob:|data:image\/|\/)/.test(value))
      if (
        !keep ||
        (name === "style" && /url\(\s*['"]?\s*javascript:/i.test(attr.value))
      )
        el.removeAttribute(attr.name)
      // A snapshot stays in its card: nothing pinned over the page.
      else if (
        name === "style" &&
        /position\s*:\s*(fixed|sticky)/i.test(attr.value)
      )
        el.setAttribute(
          "style",
          attr.value.replace(
            /position\s*:\s*(fixed|sticky)/gi,
            "position: absolute"
          )
        )
    }
  }
  return doc.body.innerHTML
}

/**
 * Bumped when the Figma reader (figma-paste.ts) changes what it builds:
 * frames pasted with an older one are rebuilt from their saved clipboard.
 */
export const FIGMA_READER = 3

// A Figma paste's clipboard as it came, kept so the frame can be rebuilt
// by a newer reader. Saved apart from the list; skipped when too big.
const rawKey = figmaRawKey
const MAX_RAW = 1_500_000

export function saveFigmaRaw(id: string, html: string) {
  if (html.length > MAX_RAW) return
  try {
    window.localStorage.setItem(rawKey(id), html)
  } catch {
    // Full: the frame still works, it just can't be rebuilt later.
  }
}
export function loadFigmaRaw(id: string) {
  try {
    return window.localStorage.getItem(rawKey(id))
  } catch {
    return null
  }
}
export function forgetFigmaRaw(id: string) {
  try {
    window.localStorage.removeItem(rawKey(id))
  } catch {
    // Nothing to forget.
  }
}

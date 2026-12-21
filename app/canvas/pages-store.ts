// Pages of the canvas, as Figma's: each is its own set of layers, edits,
// notes and camera, and the code cards can show on any of them. A page is a
// set of the canvas's storage keys under its own prefix (page 1 is the
// canvas as it was before pages, untouched); switching page reloads, so
// every store loads the new page the usual way.
//
// No imports: storage-keys.ts reads the current page from here, and
// everything else reads its keys from storage-keys.

export const BASE = "design-canvas:"
export const PAGES_KEY = `${BASE}pages`
export const MAIN = "main"
/** The pages document's format version. */
export const PAGES_VERSION = 1
const VERSION = PAGES_VERSION
const MAX_PAGES = 30
const ID = /^[a-z0-9]{4,16}$/
const CARD_ID = /^[a-z0-9][a-z0-9-]{0,59}$/
const MAX_HIDDEN = 200

export type Page = {
  id: string
  name: string
  /** Show the code cards (registry.tsx) on this page. */
  cards: boolean
  /** Code cards taken off this page one by one (their registry ids). */
  hidden?: string[]
}
export type PagesDoc = { current: string; list: Page[] }

/** What each page keeps, by name (storage-keys.ts); the rest is the person's. */
export const CONTENT_NAMES = [
  "layout",
  "edits",
  "texts",
  "shapes",
  "images",
  "imports",
  "components",
  "annotations",
] as const

/** The storage prefix of a page. Page 1 keeps the canvas's original keys. */
export const prefixFor = (id: string) =>
  id === MAIN ? BASE : `${BASE}p:${id}:`

const fresh = (): PagesDoc => ({
  current: MAIN,
  list: [{ id: MAIN, name: "Page 1", cards: true }],
})

/** A stored pages document, checked; the default (one page) when it isn't. */
export function readPagesDoc(v: unknown): PagesDoc {
  const d = v as Record<string, unknown> | null
  if (!d || typeof d !== "object" || d.v !== VERSION || !Array.isArray(d.list))
    return fresh()
  const seen = new Set<string>()
  const list: Page[] = []
  for (const p of d.list.slice(0, MAX_PAGES)) {
    const r = p as Record<string, unknown> | null
    if (
      !r ||
      typeof r.id !== "string" ||
      !(r.id === MAIN || ID.test(r.id)) ||
      seen.has(r.id) ||
      typeof r.name !== "string" ||
      !r.name.trim() ||
      r.name.length > 60 ||
      typeof r.cards !== "boolean"
    )
      continue
    seen.add(r.id)
    const hidden = Array.isArray(r.hidden)
      ? [
          ...new Set(
            r.hidden.filter(
              (c): c is string => typeof c === "string" && CARD_ID.test(c)
            )
          ),
        ].slice(0, MAX_HIDDEN)
      : []
    list.push({
      id: r.id,
      name: r.name,
      cards: r.cards,
      ...(hidden.length ? { hidden } : {}),
    })
  }
  if (!list.length) return fresh()
  const current =
    typeof d.current === "string" && seen.has(d.current)
      ? d.current
      : list[0]!.id
  return { current, list }
}

type Storage = Pick<
  globalThis.Storage,
  "getItem" | "setItem" | "removeItem" | "key" | "length"
>

function readDoc(storage: Storage): PagesDoc {
  try {
    return readPagesDoc(JSON.parse(storage.getItem(PAGES_KEY) ?? "null"))
  } catch {
    return fresh()
  }
}

/** The page this visit shows (read once, as the page's keys are built). */
export function currentPageId() {
  if (typeof window === "undefined") return MAIN
  try {
    return readDoc(window.localStorage).current
  } catch {
    return MAIN
  }
}

const rawPrefix = (id: string) => `${prefixFor(id)}figma-raw:`

function keysOf(storage: Storage, id: string) {
  const keys: string[] = CONTENT_NAMES.map((n) => `${prefixFor(id)}${n}`)
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i)
    if (k?.startsWith(rawPrefix(id))) keys.push(k)
  }
  return keys
}

/** Copy everything a page keeps to another page. */
export function copyPageData(storage: Storage, from: string, to: string) {
  for (const key of keysOf(storage, from)) {
    const value = storage.getItem(key)
    if (value !== null)
      storage.setItem(prefixFor(to) + key.slice(prefixFor(from).length), value)
  }
}

/** Forget everything a page keeps (not its image files: see imageIdsOf). */
export function deletePageData(storage: Storage, id: string) {
  for (const key of keysOf(storage, id)) storage.removeItem(key)
}

/**
 * The image files any page points at. Files are shared across pages (a
 * duplicated page keeps the same ones), so clearing the ones no image
 * points at has to look at every page, not just this one.
 */
export function imageIdsOf(storage: Storage): Set<string> {
  const ids = new Set<string>()
  for (const page of readDoc(storage).list) {
    try {
      const doc = JSON.parse(
        storage.getItem(`${prefixFor(page.id)}images`) ?? "null"
      )
      if (Array.isArray(doc?.list))
        for (const img of doc.list)
          if (typeof img?.id === "string") ids.add(img.id)
    } catch {
      // Unreadable: that page has no images to keep.
    }
    // Shapes can use a picture as their fill: those files stay too.
    try {
      const shapes = JSON.parse(
        storage.getItem(`${prefixFor(page.id)}shapes`) ?? "null"
      )
      if (Array.isArray(shapes?.list))
        for (const s of shapes.list)
          if (typeof s?.fillImage?.file === "string") ids.add(s.fillImage.file)
    } catch {
      // Unreadable: that page has no fills to keep.
    }
  }
  return ids
}

const newId = () => Math.random().toString(36).slice(2, 10).padEnd(8, "0")

class PagesStore {
  private doc: PagesDoc = fresh()
  private version = 0
  private listeners = new Set<() => void>()

  constructor() {
    if (typeof window !== "undefined") this.doc = readDoc(window.localStorage)
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  getVersion = () => this.version

  get list() {
    return this.doc.list
  }
  get current() {
    return this.doc.list.find((p) => p.id === this.doc.current)!
  }
  showsCards = () => this.current.cards

  private commit() {
    this.version++
    try {
      window.localStorage.setItem(
        PAGES_KEY,
        JSON.stringify({ v: VERSION, ...this.doc })
      )
    } catch {
      // Storage unavailable or full: pages work for this visit.
    }
    this.listeners.forEach((fn) => fn())
  }

  /** A new, empty page (without the code cards). Null when there are too many. */
  add(name?: string) {
    if (this.doc.list.length >= MAX_PAGES) return null
    const id = newId()
    const page = {
      id,
      name: name ?? `Page ${this.doc.list.length + 1}`,
      cards: false,
    }
    this.doc = { ...this.doc, list: [...this.doc.list, page] }
    this.commit()
    return id
  }

  rename(id: string, name: string) {
    const clean = name.trim().slice(0, 60)
    if (!clean) return
    this.doc = {
      ...this.doc,
      list: this.doc.list.map((p) => (p.id === id ? { ...p, name: clean } : p)),
    }
    this.commit()
  }

  /** Show or hide every code card on a page. Showing them brings back any taken off one by one. */
  setCards(id: string, on: boolean) {
    this.doc = {
      ...this.doc,
      list: this.doc.list.map((p) =>
        p.id === id ? { id: p.id, name: p.name, cards: on } : p
      ),
    }
    this.commit()
  }

  /** Take one code card off a page; the others stay. */
  hideCard(id: string, card: string) {
    if (!CARD_ID.test(card)) return
    this.doc = {
      ...this.doc,
      list: this.doc.list.map((p) =>
        p.id === id && !p.hidden?.includes(card)
          ? { ...p, hidden: [...(p.hidden ?? []), card].slice(-MAX_HIDDEN) }
          : p
      ),
    }
    this.commit()
  }

  /** A copy of a page, beside it, with everything on it. */
  duplicate(id: string) {
    const src = this.doc.list.find((p) => p.id === id)
    if (!src || this.doc.list.length >= MAX_PAGES) return null
    const copy = newId()
    copyPageData(window.localStorage, id, copy)
    const at = this.doc.list.indexOf(src)
    const list = [...this.doc.list]
    list.splice(at + 1, 0, {
      id: copy,
      name: `${src.name} copy`.slice(0, 60),
      cards: src.cards,
      ...(src.hidden?.length ? { hidden: [...src.hidden] } : {}),
    })
    this.doc = { ...this.doc, list }
    this.commit()
    return copy
  }

  /** Delete a page and everything on it; never the last one. True when it was the current one. */
  remove(id: string) {
    if (this.doc.list.length < 2) return false
    deletePageData(window.localStorage, id)
    const list = this.doc.list.filter((p) => p.id !== id)
    const wasCurrent = this.doc.current === id
    this.doc = {
      current: wasCurrent ? list[0]!.id : this.doc.current,
      list,
    }
    this.commit()
    return wasCurrent
  }

  /** Show another page: every store reads its own keys, so this reloads. */
  switchTo(id: string) {
    if (id === this.doc.current || !this.doc.list.some((p) => p.id === id))
      return
    this.doc = { ...this.doc, current: id }
    this.commit()
    window.location.reload()
  }
}

export const pages = new PagesStore()

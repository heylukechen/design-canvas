// Annotations on the canvas: pen strokes, arrows, boxes and text notes. They
// are comments on the design, not part of it — nothing here changes a preview
// or the code. Each one is pinned to the canvas item it was drawn on, in
// canvas px from that item's top-left, so moving the card moves its notes;
// one drawn on empty canvas is in plain canvas px. Saved in this browser,
// and listed in the export.
import { CANVAS_KEYS } from "../storage-keys"

export type Point = { x: number; y: number }
export type AnnotationColor = "red" | "amber" | "brand" | "ink"
export type Near = { src: string; label: string }

type Base = {
  id: string
  item: string | null
  color: AnnotationColor
  near?: Near
}
export type Annotation =
  | (Base & { kind: "pen"; points: Point[] })
  | (Base & { kind: "arrow"; from: Point; to: Point })
  | (Base & { kind: "box"; from: Point; to: Point })
  | (Base & { kind: "note"; at: Point; text: string })

export type AnnotateTool = Annotation["kind"] | "select"

/** An annotation before it has an id; Omit kept per kind so each keeps its fields. */
export type NewAnnotation = Annotation extends infer A
  ? A extends Annotation
    ? Omit<A, "id">
    : never
  : never

/** Token for each swatch, so annotations follow light and dark. */
export const ANNOTATION_COLORS: Record<AnnotationColor, string> = {
  red: "var(--destructive)",
  amber: "var(--warning)",
  brand: "var(--brand-solid)",
  ink: "var(--foreground)",
}

const KEY = CANVAS_KEYS.annotations
const VERSION = 1
const MAX = 500
const MAX_POINTS = 2000
const LIMIT = 1_000_000
const TEXT_MAX = 1000

const num = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= LIMIT
const point = (v: unknown): Point | null => {
  const p = v as Record<string, unknown> | null
  return p && num(p.x) && num(p.y) ? { x: p.x, y: p.y } : null
}
const str = (v: unknown, max: number) =>
  typeof v === "string" && v.length <= max ? v : null

/** Saved annotations are plain data, checked field by field. */
function read(v: unknown): Annotation | null {
  if (!v || typeof v !== "object") return null
  const a = v as Record<string, unknown>
  const id = str(a.id, 40)
  const item = a.item === null ? null : str(a.item, 120)
  const color = str(a.color, 10) as AnnotationColor | null
  if (
    !id ||
    (a.item !== null && !item) ||
    !color ||
    !(color in ANNOTATION_COLORS)
  ) {
    return null
  }
  const nearRaw = a.near as Record<string, unknown> | undefined
  const near =
    nearRaw && str(nearRaw.src, 300) && str(nearRaw.label, 200)
      ? { src: nearRaw.src as string, label: nearRaw.label as string }
      : undefined
  const base = { id, item: item ?? null, color, near }
  switch (a.kind) {
    case "pen": {
      if (
        !Array.isArray(a.points) ||
        a.points.length < 2 ||
        a.points.length > MAX_POINTS
      )
        return null
      const points = a.points.map(point)
      return points.every(Boolean)
        ? { ...base, kind: "pen", points: points as Point[] }
        : null
    }
    case "arrow":
    case "box": {
      const from = point(a.from)
      const to = point(a.to)
      return from && to ? { ...base, kind: a.kind, from, to } : null
    }
    case "note": {
      const at = point(a.at)
      const text = str(a.text, TEXT_MAX)
      return at && text ? { ...base, kind: "note", at, text } : null
    }
    default:
      return null
  }
}

class AnnotationsStore {
  list: Annotation[] = []
  selected: string | null = null
  /** The note whose text is being typed, if any. */
  editing: string | null = null
  color: AnnotationColor = "red"
  private undoStack: Annotation[][] = []
  private redoStack: Annotation[][] = []
  private loaded = false
  private version = 0
  private listeners = new Set<() => void>()
  private timer: ReturnType<typeof setTimeout> | undefined

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  getVersion = () => this.version
  private emit(save = false) {
    this.version++
    if (save) {
      clearTimeout(this.timer)
      this.timer = setTimeout(() => this.save(), 300)
    }
    this.listeners.forEach((fn) => fn())
  }

  load() {
    if (this.loaded) return
    this.loaded = true
    try {
      const doc = JSON.parse(window.localStorage.getItem(KEY) ?? "null")
      if (doc?.v === VERSION && Array.isArray(doc.list)) {
        this.list = doc.list
          .slice(0, MAX)
          .map(read)
          .filter(Boolean) as Annotation[]
      }
    } catch {
      // Unreadable — start empty.
    }
    window.addEventListener("pagehide", () => this.save())
    this.emit()
  }

  private save() {
    clearTimeout(this.timer)
    try {
      window.localStorage.setItem(
        KEY,
        JSON.stringify({ v: VERSION, list: this.list })
      )
    } catch {
      // Storage unavailable or full — annotations stay for this visit.
    }
  }

  /** Every change goes through here, so undo restores whole lists. */
  private set(next: Annotation[]) {
    this.undoStack.push(this.list)
    this.redoStack = []
    this.list = next.slice(0, MAX)
    this.emit(true)
  }

  add(a: NewAnnotation) {
    const id = Math.random().toString(36).slice(2, 10)
    this.set([...this.list, { ...a, id } as Annotation])
    return id
  }
  update(id: string, patch: Partial<Annotation>) {
    this.set(
      this.list.map((a) =>
        a.id === id ? ({ ...a, ...patch } as Annotation) : a
      )
    )
  }
  remove(id: string) {
    if (this.selected === id) this.selected = null
    this.set(this.list.filter((a) => a.id !== id))
  }
  clear = () => {
    if (!this.list.length) return
    this.selected = null
    this.set([])
  }

  select(id: string | null) {
    this.selected = id
    this.emit()
  }
  setEditing(id: string | null) {
    this.editing = id
    this.emit()
  }
  setColor = (color: AnnotationColor) => {
    this.color = color
    if (this.selected) this.update(this.selected, { color })
    else this.emit()
  }

  undo() {
    const prev = this.undoStack.pop()
    if (!prev) return
    this.redoStack.push(this.list)
    this.list = prev
    this.emit(true)
  }
  redo() {
    const next = this.redoStack.pop()
    if (!next) return
    this.undoStack.push(this.list)
    this.list = next
    this.emit(true)
  }

  onItem(item: string) {
    return this.list.filter((a) => a.item === item)
  }
}

export const annotations = new AnnotationsStore()

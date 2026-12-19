// Shapes drawn on the canvas — rectangles, ellipses, lines, frames — and
// the groups and frames arrange.ts makes from a selection. A frame or group
// also holds other canvas-made elements: those name it as their `parent`
// (nest.ts) and sit in it at x / y, or in its flow when it has auto layout.
// canvas-shapes.tsx draws and renders them.

import { isId, isNum, readItem, readNest, type Nest } from "./nest"
import { PlacedStore, type NewRecord } from "./placed-store"
import { CANVAS_KEYS } from "../storage-keys"

export type ShapeKind = "rect" | "ellipse" | "line" | "frame" | "group"
/** The kinds a tool draws (groups are made from a selection). */
export type DrawnKind = Exclude<ShapeKind, "group">
export type Grid = { cols: number; gutter: number; margin: number }
/** A picture as the fill of a rectangle, ellipse or frame. */
export type FillImage = {
  /** The image file's id (images-store.ts keeps the files). */
  file: string
  name: string
  fit: "cover" | "contain"
}

export type AutoLayout = {
  dir: "row" | "column"
  gap: number
  /** Padding all round; `px` / `py` (when set) override it on each axis. */
  pad: number
  px?: number
  py?: number
  /** One side on its own (top, right, bottom, left), over px / py. */
  pt?: number
  pr?: number
  pb?: number
  pl?: number
  /** Across the direction, and along it; unset is start. */
  align?: "start" | "center" | "end" | "stretch"
  justify?: "start" | "center" | "end" | "between"
  wrap?: boolean
  /** Hug what's inside, or hold the frame's own w / h; unset is hug. */
  sizeW?: "hug" | "fixed"
  sizeH?: "hug" | "fixed"
}

export type CanvasShape = Nest & {
  id: string
  kind: ShapeKind
  item: string | null
  x: number
  y: number
  w: number
  h: number
  /** Lines only: degrees from horizontal. */
  angle: number
  /** Frames only: stack what's inside, as Figma's auto layout (⇧A). */
  auto?: AutoLayout
  /** Rectangles, ellipses and frames: a picture over the fill colour. */
  fillImage?: FillImage
  /** Frames: cut off what sticks out of it. */
  clip?: boolean
  /** Frames: a column grid drawn over it, to line things up on. */
  grid?: Grid
  /** "Frame 1": given when it's made and kept, as Figma's layer names. */
  name?: string
  /**
   * Frames: a section — a titled area that organises the canvas. It sits
   * behind everything, has no layout or clipping of its own, and (as
   * Figma's) is meant to be top-level.
   */
  section?: true
}

const KINDS: ShapeKind[] = ["rect", "ellipse", "line", "frame", "group"]

export const SHAPE_NAMES: Record<ShapeKind, string> = {
  rect: "Rectangle",
  ellipse: "Ellipse",
  line: "Line",
  frame: "Frame",
  group: "Group",
}

/** The data-src a shape carries, so change records key on it. */
export const shapeSrc = (id: string) => `canvas-shape/${id}.tsx:1:1`
export const isShapeSrc = (src: string) => src.startsWith("canvas-shape/")

function readAuto(v: unknown): AutoLayout | null {
  const a = v as Record<string, unknown> | null
  if (!a || (a.dir !== "row" && a.dir !== "column")) return null
  if (!isNum(a.gap, 2000) || !isNum(a.pad, 2000)) return null
  for (const k of ["px", "py", "pt", "pr", "pb", "pl"] as const)
    if (a[k] !== undefined && !(isNum(a[k], 2000) && (a[k] as number) >= 0))
      return null
  const pick = <T extends string>(v: unknown, ok: T[]) =>
    v === undefined ? undefined : ok.includes(v as T) ? (v as T) : null
  const align = pick(a.align, ["start", "center", "end", "stretch"] as const)
  const justify = pick(a.justify, [
    "start",
    "center",
    "end",
    "between",
  ] as const)
  const sizeW = pick(a.sizeW, ["hug", "fixed"] as const)
  const sizeH = pick(a.sizeH, ["hug", "fixed"] as const)
  if (align === null || justify === null || sizeW === null || sizeH === null)
    return null
  if (a.wrap !== undefined && typeof a.wrap !== "boolean") return null
  return {
    dir: a.dir,
    gap: a.gap,
    pad: a.pad,
    ...(a.px !== undefined ? { px: a.px as number } : {}),
    ...(a.py !== undefined ? { py: a.py as number } : {}),
    ...(a.pt !== undefined ? { pt: a.pt as number } : {}),
    ...(a.pr !== undefined ? { pr: a.pr as number } : {}),
    ...(a.pb !== undefined ? { pb: a.pb as number } : {}),
    ...(a.pl !== undefined ? { pl: a.pl as number } : {}),
    ...(align ? { align } : {}),
    ...(justify ? { justify } : {}),
    ...(a.wrap ? { wrap: true } : {}),
    ...(sizeW ? { sizeW } : {}),
    ...(sizeH ? { sizeH } : {}),
  }
}

function readGrid(v: unknown): Grid | null {
  const g = v as Record<string, unknown> | null
  if (!g || typeof g !== "object") return null
  if (
    !isNum(g.cols, 24) ||
    !Number.isInteger(g.cols) ||
    (g.cols as number) < 1 ||
    !isNum(g.gutter, 400) ||
    (g.gutter as number) < 0 ||
    !isNum(g.margin, 400) ||
    (g.margin as number) < 0
  )
    return null
  return {
    cols: g.cols as number,
    gutter: g.gutter as number,
    margin: g.margin as number,
  }
}

/** A stored fill image, checked; undefined when there is none, null when it's malformed. */
function readFillImage(v: unknown): FillImage | undefined | null {
  if (v === undefined) return undefined
  const f = v as Record<string, unknown> | null
  if (
    !f ||
    typeof f !== "object" ||
    !isId(f.file) ||
    typeof f.name !== "string" ||
    f.name.length > 200 ||
    (f.fit !== "cover" && f.fit !== "contain")
  )
    return null
  return { file: f.file, name: f.name, fit: f.fit }
}

function read(v: unknown): CanvasShape | null {
  const t = v as Record<string, unknown> | null
  if (!t || !isId(t.id) || !KINDS.includes(t.kind as ShapeKind)) return null
  const nest = readNest(t)
  const item = readItem(t.item)
  const auto = t.auto === undefined ? undefined : readAuto(t.auto)
  const grid = t.grid === undefined ? undefined : readGrid(t.grid)
  if (!nest || item === undefined || auto === null || grid === null) return null
  if (t.clip !== undefined && typeof t.clip !== "boolean") return null
  if (t.section !== undefined && t.section !== true) return null
  if (t.section && t.kind !== "frame") return null
  const fillImage = readFillImage(t.fillImage)
  if (fillImage === null) return null
  if (
    t.name !== undefined &&
    (typeof t.name !== "string" || t.name.length > 60)
  )
    return null
  if (
    !isNum(t.x) ||
    !isNum(t.y) ||
    !isNum(t.w, 20_000) ||
    !isNum(t.h, 20_000) ||
    !isNum(t.angle, 360)
  )
    return null
  return {
    id: t.id,
    kind: t.kind as ShapeKind,
    item,
    x: t.x,
    y: t.y,
    w: t.w,
    h: t.h,
    angle: t.angle,
    ...nest,
    ...(auto ? { auto } : {}),
    ...(t.clip ? { clip: true } : {}),
    ...(t.section ? { section: true as const } : {}),
    ...(fillImage ? { fillImage } : {}),
    ...(grid ? { grid } : {}),
    ...(t.name !== undefined ? { name: t.name as string } : {}),
  }
}

// Texts and images inside a frame are removed with it; their stores sign up.
const childRemovers: ((parent: string) => void)[] = []
export const onFrameRemoved = (fn: (parent: string) => void) =>
  childRemovers.push(fn)

class ShapesStore extends PlacedStore<CanvasShape> {
  constructor() {
    super({
      key: CANVAS_KEYS.shapes,
      version: 1,
      max: 300,
      read,
      noun: "shapes",
    })
  }

  /** Names it "Rectangle 3" (one past the highest of its kind) unless named. */
  add(record: NewRecord<CanvasShape>) {
    const base = record.section ? "Section" : SHAPE_NAMES[record.kind]
    const taken = this.list
      .filter((s) => s.kind === record.kind && !!s.section === !!record.section)
      .map((s) => Number(shapeName(s).slice(base.length + 1)) || 0)
    return super.add({
      ...record,
      name: record.name ?? `${base} ${Math.max(0, ...taken) + 1}`,
    })
  }

  /** A frame or group goes with what's inside it, as in Figma. */
  remove(id: string) {
    for (const child of this.list.filter((s) => s.parent === id))
      this.remove(child.id)
    for (const drop of childRemovers) drop(id)
    super.remove(id)
  }
}

export const shapes = new ShapesStore()

/** The picture files shapes use as fills, once each. */
export function fillImages() {
  const seen = new Map<string, FillImage>()
  for (const s of shapes.list)
    if (s.fillImage && !seen.has(s.fillImage.file))
      seen.set(s.fillImage.file, s.fillImage)
  return [...seen.values()]
}

/** Its layer name; shapes saved before names were kept count per kind. */
export function shapeName(s: CanvasShape) {
  if (s.name) return s.name
  const same = shapes.list.filter((x) => x.kind === s.kind)
  return `${SHAPE_NAMES[s.kind]} ${same.indexOf(s) + 1}`
}

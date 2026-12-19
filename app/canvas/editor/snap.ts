// Snapping, as Figma's smart guides: while something moves or resizes, its
// edges and centre catch the edges and centres of what's around it — other
// canvas-made elements, the card it's on, its frame, ruler guides — and a
// line shows what it caught. Everything here is in canvas units (screen px
// ÷ zoom, from the camera's origin), so a pan or zoom mid-drag changes
// nothing. The maths is pure; collectTargets reads the page.

import { shapes } from "./shapes-store"
import { readCamera, tools } from "./tools-store"

/** A box in canvas units. */
export type Box = { l: number; t: number; r: number; b: number }
/** A line to show: `axis` "x" is vertical at x = `at`, from y `from` to `to`. */
export type Guide = {
  axis: "x" | "y"
  at: number
  from: number
  to: number
  /** A spacing marker's size ("24"), drawn at its middle. */
  label?: string
}
/** Ruler guides: x positions of vertical ones, y of horizontal ones. */
export type Lines = { xs: number[]; ys: number[] }

export type XEdge = "l" | "c" | "r"
export type YEdge = "t" | "c" | "b"

const EPS = 0.01

export const union = (boxes: Box[]): Box => ({
  l: Math.min(...boxes.map((b) => b.l)),
  t: Math.min(...boxes.map((b) => b.t)),
  r: Math.max(...boxes.map((b) => b.r)),
  b: Math.max(...boxes.map((b) => b.b)),
})

export const shift = (b: Box, dx: number, dy: number): Box => ({
  l: b.l + dx,
  t: b.t + dy,
  r: b.r + dx,
  b: b.b + dy,
})

const xOf = (b: Box, e: XEdge) =>
  e === "l" ? b.l : e === "r" ? b.r : (b.l + b.r) / 2
const yOf = (b: Box, e: YEdge) =>
  e === "t" ? b.t : e === "b" ? b.b : (b.t + b.b) / 2

/**
 * How far to nudge `box` so one of its edges (or its centre) lands on the
 * nearest target edge within `tol`, on each axis, and the lines to show.
 * `edges` limits which of the box's edges may catch (a resize moves only
 * some); an empty list turns that axis off.
 */
export function snapBox(
  box: Box,
  targets: Box[],
  lines: Lines,
  tol: number,
  edges: { x?: XEdge[]; y?: YEdge[] } = {}
): {
  dx: number
  dy: number
  guides: Guide[]
  snappedX: boolean
  snappedY: boolean
} {
  const xs = edges.x ?? ["l", "c", "r"]
  const ys = edges.y ?? ["t", "c", "b"]
  let dx = 0
  let dy = 0
  let bestX = tol + EPS
  let bestY = tol + EPS
  const tryX = (at: number) => {
    for (const e of xs) {
      const d = at - xOf(box, e)
      if (Math.abs(d) < bestX - EPS) {
        bestX = Math.abs(d)
        dx = d
      }
    }
  }
  const tryY = (at: number) => {
    for (const e of ys) {
      const d = at - yOf(box, e)
      if (Math.abs(d) < bestY - EPS) {
        bestY = Math.abs(d)
        dy = d
      }
    }
  }
  for (const t of targets) {
    for (const e of ["l", "c", "r"] as const) tryX(xOf(t, e))
    for (const e of ["t", "c", "b"] as const) tryY(yOf(t, e))
  }
  lines.xs.forEach(tryX)
  lines.ys.forEach(tryY)
  if (bestX > tol) dx = 0
  if (bestY > tol) dy = 0

  // The lines: through every target edge the snapped box now shares.
  const at = shift(box, dx, dy)
  const guides: Guide[] = []
  const line = (axis: "x" | "y", pos: number) => {
    const hits = targets.filter((t) =>
      (axis === "x"
        ? [t.l, (t.l + t.r) / 2, t.r]
        : [t.t, (t.t + t.b) / 2, t.b]
      ).some((v) => Math.abs(v - pos) < EPS)
    )
    if (!hits.length) return
    const all = [at, ...hits]
    guides.push(
      axis === "x"
        ? {
            axis,
            at: pos,
            from: Math.min(...all.map((b) => b.t)),
            to: Math.max(...all.map((b) => b.b)),
          }
        : {
            axis,
            at: pos,
            from: Math.min(...all.map((b) => b.l)),
            to: Math.max(...all.map((b) => b.r)),
          }
    )
  }
  if (bestX <= tol) for (const e of xs) line("x", xOf(at, e))
  if (bestY <= tol) for (const e of ys) line("y", yOf(at, e))
  return { dx, dy, guides, snappedX: bestX <= tol, snappedY: bestY <= tol }
}

/** A screen rect in canvas units. */
export function toBox(r: {
  left: number
  top: number
  right: number
  bottom: number
}): Box {
  const cam = readCamera()
  return {
    l: (r.left - cam.x) / cam.z,
    t: (r.top - cam.y) / cam.z,
    r: (r.right - cam.x) / cam.z,
    b: (r.bottom - cam.y) / cam.z,
  }
}

/** A screen point in canvas units. */
export function toCanvasPoint(clientX: number, clientY: number) {
  const cam = readCamera()
  return { x: (clientX - cam.x) / cam.z, y: (clientY - cam.y) / cam.z }
}

/** How close, in screen px, an edge must be to catch. */
export const SNAP_PX = 6

const PLACED =
  "[data-canvas-shape], [data-canvas-text], [data-canvas-image], [data-canvas-import], [data-canvas-component]"
// A card's own elements count too, for what's being moved on that card;
// capped, since a card can render hundreds.
const MAX_CARD_TARGETS = 400

/** x positions, in canvas units, of each column's two edges in a frame's grid. */
function columnEdges(
  grid: { cols: number; gutter: number; margin: number },
  frame: HTMLElement
) {
  const r = frame.getBoundingClientRect()
  const z = readCamera().z
  const width = frame.clientWidth
  const col =
    (width - grid.margin * 2 - grid.gutter * (grid.cols - 1)) / grid.cols
  if (!(col > 0)) return []
  const edges: number[] = []
  for (let i = 0; i < grid.cols; i++) {
    const left = grid.margin + i * (col + grid.gutter)
    for (const local of [left, left + col])
      edges.push(toCanvasPoint(r.left + (frame.clientLeft + local) * z, 0).x)
  }
  return edges
}

/**
 * What the `moving` elements can snap to: every other canvas-made element
 * on screen, the cards' frames, the elements of the cards they sit on, and
 * the ruler guides while rulers are on.
 */
export function collectTargets(moving: HTMLElement[]): {
  targets: Box[]
  lines: Lines
} {
  const mine = (el: Element) => moving.some((m) => m === el || m.contains(el))
  const onScreen = (r: DOMRect) =>
    (r.width > 0 || r.height > 0) &&
    r.right >= 0 &&
    r.bottom >= 0 &&
    r.left <= window.innerWidth &&
    r.top <= window.innerHeight
  const targets: Box[] = []
  const add = (el: Element) => {
    const r = el.getBoundingClientRect()
    if (onScreen(r)) targets.push(toBox(r))
  }
  for (const el of document.querySelectorAll(PLACED)) {
    if (mine(el) || el.closest("[data-canvas-hidden]")) continue
    add(el)
  }
  // The card's frame is the box under its name.
  for (const card of document.querySelectorAll("[data-canvas-item]")) {
    const frame = card.lastElementChild
    if (frame) add(frame)
  }
  const cards = new Set(
    moving.flatMap((m) => {
      const card = m.closest("[data-canvas-item]")
      return card ? [card] : []
    })
  )
  let n = 0
  for (const card of cards) {
    for (const el of card.querySelectorAll("[data-src]")) {
      if (n >= MAX_CARD_TARGETS) break
      // A placed component's insides are the library's, not layers.
      if (
        el.matches(PLACED) ||
        mine(el) ||
        el.closest("[data-canvas-component]")
      )
        continue
      const before = targets.length
      add(el)
      n += targets.length - before
    }
  }
  const lines: Lines = tools.rulers
    ? { xs: [...tools.guides.v], ys: [...tools.guides.h] }
    : { xs: [], ys: [] }
  // The column edges of the frame it's in, while grids are shown.
  if (tools.grids) {
    const frames = new Set(
      moving.flatMap((m) => {
        const f = m.parentElement?.closest<HTMLElement>("[data-canvas-shape]")
        return f ? [f] : []
      })
    )
    for (const f of frames) {
      const grid = shapes.get(f.getAttribute("data-canvas-shape") ?? "")?.grid
      if (grid) lines.xs.push(...columnEdges(grid, f))
    }
  }
  return { targets, lines }
}

// The guide lines on show, for the overlay (snap-guides.tsx).
let shown: Guide[] = []
const listeners = new Set<() => void>()
export const snapGuides = {
  get: () => shown,
  set(next: Guide[]) {
    if (!next.length && !shown.length) return
    shown = next
    listeners.forEach((fn) => fn())
  },
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
}

// Smart spacing, as Figma's: while something moves, it also catches the
// gaps between the things round it — an equal gap on both sides of it, or
// the same gap two neighbours already have — and shows the gap's size. And
// Tidy up evens out a row or column of layers to the nearest spacing token.
// Pure maths in canvas units; move.ts and align.ts do the reading and moving.

import type { Box, Guide } from "./snap"
import { SPACING } from "./tokens"

const EPS = 0.01

/** The spacing tokens' sizes in px (0, 2, 4, 6, 8 … 64), ascending. */
export const SPACING_PX = SPACING.map((t) => parseFloat(t.value)).sort(
  (a, b) => a - b
)

/** The token size nearest a gap (ties go to the smaller). */
export function nearestSpacing(gap: number, steps = SPACING_PX) {
  return steps.reduce((best, s) =>
    Math.abs(s - gap) < Math.abs(best - gap) ? s : best
  )
}

type Axis = "x" | "y"
const edges = (axis: Axis) =>
  axis === "x"
    ? ({ s: "l", e: "r", cs: "t", ce: "b" } as const)
    : ({ s: "t", e: "b", cs: "l", ce: "r" } as const)

/** A box this close to lining up (as a share of its size) is taken as meant to. */
const NEAR = 0.25

/**
 * Tidy up `boxes`: lay them out as the rows they are in. Boxes that share a
 * row (a box's middle is within the row's height) are spaced evenly along it;
 * the rows are spaced evenly down the page. Each gap is the average gap there
 * now, rounded to the nearest spacing token. Layers that are nearly lined up
 * (a top, or a left edge, within a quarter of the layer's size) are lined up;
 * the rest keep their offset. The top-left stays put. Null with fewer than
 * two. `deltas` follow the order of `boxes`; `gap` is the gap that mattered
 * (down a column of single layers, the vertical one; otherwise the one along
 * the rows).
 */
export function tidyDeltas(boxes: Box[], steps = SPACING_PX) {
  if (boxes.length < 2) return null
  const order = boxes
    .map((_, i) => i)
    .sort((p, q) => boxes[p]!.t - boxes[q]!.t || boxes[p]!.l - boxes[q]!.l)
  const rows: number[][] = []
  let bottom = 0
  for (const i of order) {
    const b = boxes[i]!
    const row = rows[rows.length - 1]
    if (row && (b.t + b.b) / 2 < bottom) {
      row.push(i)
      bottom = Math.max(bottom, b.b)
    } else {
      rows.push([i])
      bottom = b.b
    }
  }
  for (const row of rows) row.sort((p, q) => boxes[p]!.l - boxes[q]!.l)
  const span = (row: number[]) => ({
    t: Math.min(...row.map((i) => boxes[i]!.t)),
    b: Math.max(...row.map((i) => boxes[i]!.b)),
  })

  let along = 0
  let alongN = 0
  for (const row of rows)
    for (let k = 1; k < row.length; k++) {
      along += Math.max(0, boxes[row[k]!]!.l - boxes[row[k - 1]!]!.r)
      alongN++
    }
  let down = 0
  for (let k = 1; k < rows.length; k++)
    down += Math.max(0, span(rows[k]!).t - span(rows[k - 1]!).b)
  const gapX = alongN ? nearestSpacing(along / alongN, steps) : 0
  const gapY =
    rows.length > 1 ? nearestSpacing(down / (rows.length - 1), steps) : 0

  const left = Math.min(...boxes.map((b) => b.l))
  const deltas = boxes.map(() => ({ dx: 0, dy: 0 }))
  let top = span(rows[0]!).t
  for (const row of rows) {
    const { t, b } = span(row)
    const first = boxes[row[0]!]!
    let x =
      Math.abs(first.l - left) <= NEAR * (first.r - first.l) ? left : first.l
    for (const i of row) {
      const box = boxes[i]!
      const off = box.t - t
      const y = top + (off <= NEAR * (box.b - box.t) ? 0 : off)
      deltas[i] = { dx: x - box.l, dy: y - box.t }
      x += box.r - box.l + gapX
    }
    top += b - t + gapY
  }
  const singles = rows.length > 1 && rows.every((r) => r.length === 1)
  return { gapX, gapY, gap: singles || !alongN ? gapY : gapX, deltas }
}

type Snap = { d: number; gap: number; pair?: [Box, Box] }

/** Snap on one axis: how far to move `box`, the gap it gets, and what it matched. */
function snapAxis(box: Box, targets: Box[], tol: number, axis: Axis) {
  const { s, e, cs, ce } = edges(axis)
  const near = targets
    .filter((t) => t[cs] < box[ce] - EPS && t[ce] > box[cs] + EPS)
    .sort((p, q) => p[s] - q[s])
  const left = near
    .filter((t) => t[e] <= box[s] + EPS)
    .sort((p, q) => q[e] - p[e])[0]
  const right = near.filter((t) => t[s] >= box[e] - EPS)[0]
  const size = box[e] - box[s]
  const found: Snap[] = []
  const add = (d: number, gap: number, pair?: [Box, Box]) => {
    if (gap >= 1 && Math.abs(d) <= tol) found.push({ d, gap, pair })
  }
  // The same space on both sides of it.
  if (left && right) {
    const room = right[s] - left[e] - size
    if (room >= 2) add(left[e] + room / 2 - box[s], room / 2)
  }
  // The space two of its neighbours already have between them.
  for (let i = 0; i + 1 < near.length; i++) {
    const g = near[i + 1]![s] - near[i]![e]
    if (g < 1) continue
    const pair: [Box, Box] = [near[i]!, near[i + 1]!]
    if (left) add(left[e] + g - box[s], g, pair)
    if (right) add(right[s] - g - size - box[s], g, pair)
  }
  found.sort((p, q) => Math.abs(p.d) - Math.abs(q.d))
  return { best: found[0], left, right }
}

/** A marker for the gap between `a` and `b` along `axis`, drawn across their shared span. */
function marker(a: Box, b: Box, axis: Axis): Guide {
  const { e, s, cs, ce } = edges(axis)
  const lo = Math.max(a[cs], b[cs])
  const hi = Math.min(a[ce], b[ce])
  const mid = (lo + hi) / 2
  const gap = b[s] - a[e]
  return {
    // A horizontal gap is drawn as a horizontal line (axis "y" at that y).
    axis: axis === "x" ? "y" : "x",
    at: mid,
    from: a[e],
    to: b[s],
    label: String(Math.round(gap * 10) / 10),
  }
}

/**
 * Catch equal spacing for a box being moved: the nudge on each axis (0 when
 * nothing is close enough or that axis is off) and the gap markers to draw.
 */
export function spacingSnap(
  box: Box,
  targets: Box[],
  tol: number,
  on: { x?: boolean; y?: boolean } = {}
) {
  let dx = 0
  let dy = 0
  const guides: Guide[] = []
  for (const axis of ["x", "y"] as const) {
    if (on[axis] === false) continue
    const { best, left, right } = snapAxis(box, targets, tol, axis)
    if (!best) continue
    if (axis === "x") dx = best.d
    else dy = best.d
    const moved = {
      l: box.l + dx,
      r: box.r + dx,
      t: box.t + dy,
      b: box.b + dy,
    }
    const { s, e } = edges(axis)
    const same = (g: number) => Math.abs(g - best.gap) < EPS
    if (left && same(moved[s] - left[e])) guides.push(marker(left, moved, axis))
    if (right && same(right[s] - moved[e]))
      guides.push(marker(moved, right, axis))
    if (best.pair) guides.push(marker(best.pair[0], best.pair[1], axis))
  }
  return { dx, dy, guides }
}

/**
 * Equal spacing for a resize: the edge being dragged catches a gap to its
 * neighbour equal to one that's already there — between two neighbours, or
 * on the side that isn't moving. `box` is where the drag has the box; the
 * result is how far the dragged edge moves on each axis (0 when nothing is
 * close enough, the edge doesn't move on that axis, or `on` turns it off) and
 * the markers to draw.
 */
export function edgeSpacingSnap(
  box: Box,
  targets: Box[],
  tol: number,
  handle: { hx: number; hy: number },
  on: { x?: boolean; y?: boolean } = {}
) {
  let dx = 0
  let dy = 0
  const guides: Guide[] = []
  for (const axis of ["x", "y"] as const) {
    const dir = axis === "x" ? handle.hx : handle.hy
    if (!dir || on[axis] === false) continue
    const { s, e, cs, ce } = edges(axis)
    const near = targets
      .filter((t) => t[cs] < box[ce] - EPS && t[ce] > box[cs] + EPS)
      .sort((p, q) => p[s] - q[s])
    // The dragged edge's neighbour, and the one on the fixed side.
    const ahead =
      dir > 0
        ? near.find((t) => t[s] >= box[e] - EPS)
        : [...near].reverse().find((t) => t[e] <= box[s] + EPS)
    if (!ahead) continue
    const behind =
      dir > 0
        ? [...near].reverse().find((t) => t[e] <= box[s] + EPS)
        : near.find((t) => t[s] >= box[e] - EPS)
    const gaps: { g: number; pair?: [Box, Box] }[] = []
    for (let i = 0; i + 1 < near.length; i++) {
      const g = near[i + 1]![s] - near[i]![e]
      if (g >= 1) gaps.push({ g, pair: [near[i]!, near[i + 1]!] })
    }
    if (behind) {
      const g = dir > 0 ? box[s] - behind[e] : behind[s] - box[e]
      if (g >= 1) gaps.push({ g })
    }
    let best: { d: number; g: number; pair?: [Box, Box] } | null = null
    for (const { g, pair } of gaps) {
      const d = dir > 0 ? ahead[s] - g - box[e] : ahead[e] + g - box[s]
      if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d)))
        best = { d, g, pair }
    }
    if (!best) continue
    if (axis === "x") dx = best.d
    else dy = best.d
    const moved = { ...box }
    if (axis === "x") {
      if (dir > 0) moved.r += best.d
      else moved.l += best.d
    } else if (dir > 0) moved.b += best.d
    else moved.t += best.d
    guides.push(
      dir > 0 ? marker(moved, ahead, axis) : marker(ahead, moved, axis)
    )
    if (best.pair) guides.push(marker(best.pair[0], best.pair[1], axis))
  }
  return { dx, dy, guides }
}

// What changes in a record when an element is scaled (the Scale tool, K):
// pure, so it's tested without a page. scale.tsx does the reading and writing.

import type { Entity, Placed } from "./entities"
import type { AutoLayout, CanvasShape } from "./shapes-store"
import type { CanvasText } from "./texts-store"

export const round = (n: number) => Math.round(n * 100) / 100
export const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, round(n)))

const SIDES = ["px", "py", "pt", "pr", "pb", "pl"] as const

function scaleAuto(a: AutoLayout, s: number): AutoLayout {
  const out: AutoLayout = {
    ...a,
    gap: clamp(a.gap * s, 0, 2000),
    pad: clamp(a.pad * s, 0, 2000),
  }
  for (const k of SIDES)
    if (a[k] !== undefined) out[k] = clamp(a[k]! * s, 0, 2000)
  return out
}

/**
 * The record fields that change when an element (and not just its place)
 * is scaled by `s`: its size, its layout's spacing, its grid, its limits.
 * Positions are left to the caller (a root moves with the box; what's
 * inside scales its offsets).
 */
export function scaleFields(
  store: Entity["store"],
  rec: Placed,
  s: number
): Record<string, unknown> {
  if (store === "shape") {
    const r = rec as CanvasShape
    const out: Record<string, unknown> = { w: clamp(r.w * s, 1, 20_000) }
    // A line's height is its thickness, which stays.
    if (r.kind !== "line") out.h = clamp(r.h * s, 1, 20_000)
    if (r.auto) out.auto = scaleAuto(r.auto, s)
    if (r.grid)
      out.grid = {
        ...r.grid,
        margin: clamp(r.grid.margin * s, 0, 400),
        gutter: clamp(r.grid.gutter * s, 0, 400),
      }
    for (const k of ["minW", "maxW", "minH", "maxH"] as const) {
      const v = (rec as unknown as Record<string, number | undefined>)[k]
      if (v !== undefined) out[k] = clamp(v * s, 1, 20_000)
    }
    return out
  }
  if (store === "text") {
    const w = (rec as CanvasText).w
    return w !== undefined ? { w: clamp(w * s, 1, 20_000) } : {}
  }
  // A library component or a reference keeps its own look: it is drawn
  // bigger (zoom) rather than resized, and a fixed width scales with it.
  if (store === "component" || store === "import") {
    const out: Record<string, unknown> = {
      zoom: Math.min(
        50,
        Math.max(0.05, Math.round((rec.zoom ?? 1) * s * 1000) / 1000)
      ),
    }
    const w = store === "component" ? (rec as { w?: number }).w : undefined
    if (w !== undefined) out.w = clamp(w * s, 1, 20_000)
    return out
  }
  return {}
}

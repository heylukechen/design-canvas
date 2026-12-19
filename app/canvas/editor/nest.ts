// Where a canvas-made element sits beyond its card, for shapes, texts and
// images alike (nesting.ts renders it; arrange.ts changes it), and the
// checks every store's reader shares. No imports, so every store can use it
// without an import cycle.

/**
 * Where a canvas-made element (shape, text, image) sits beyond its card:
 * inside a frame or group, its place in an auto layout's flow, and its
 * stacking (Bring to front / Send to back).
 */
export type PinH = "left" | "right" | "both" | "center" | "scale"
export type PinV = "top" | "bottom" | "both" | "center" | "scale"
/** How a layer follows its frame when the frame is resized (Figma's constraints). */
export type Pin = { h?: PinH; v?: PinV }
const PIN_H: PinH[] = ["left", "right", "both", "center", "scale"]
const PIN_V: PinV[] = ["top", "bottom", "both", "center", "scale"]

export type Nest = {
  parent?: string
  order?: number
  z?: number
  /** Not shown on the canvas (Layers' eye), still listed in Layers. */
  hidden?: boolean
  /** Can't be picked on the canvas (Layers' lock), only from Layers. */
  locked?: boolean
  /** Turned this many degrees about its centre (not lines: they have an angle). */
  rot?: number
  /**
   * Drawn this many times its size (the Scale tool, K). For what has a size
   * of its own to keep — a library component, a reference — so it can't be
   * resized by handles; unset is 1.
   */
  zoom?: number
  /** Constraints in a frame; unset is left / top. */
  pin?: Pin
  /** In an auto layout: fills the width / height the layout gives it. */
  fillX?: boolean
  fillY?: boolean
  /** In an auto layout: ignores it, and sits at x / y instead. */
  abs?: boolean
  /** Limits on a size the layout sets (an auto layout frame, a layer that fills). */
  minW?: number
  maxW?: number
  minH?: number
  maxH?: number
}

const LIMITS = ["minW", "maxW", "minH", "maxH"] as const

// Checks every store's reader shares: nothing read back from storage is
// trusted, so each field is checked for type and range.

/** A record id: 4–16 lowercase letters and digits (placed-store newId). */
export const isId = (v: unknown): v is string =>
  typeof v === "string" && /^[a-z0-9]{4,16}$/.test(v)

/** A finite number within ±max. */
export const isNum = (v: unknown, max = 1_000_000): v is number =>
  typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max

/** A card id, or null for the canvas; undefined when it's malformed. */
export function readItem(v: unknown): string | null | undefined {
  if (v === null) return null
  return typeof v === "string" && v.length <= 120 ? v : undefined
}

/** A stored Nest, checked; null when it's malformed. */
export function readNest(t: Record<string, unknown>): Nest | null {
  if (t.parent !== undefined && !isId(t.parent)) return null
  if (t.order !== undefined && !isNum(t.order, 10_000)) return null
  if (t.z !== undefined && !isNum(t.z, 10_000)) return null
  if (t.hidden !== undefined && typeof t.hidden !== "boolean") return null
  if (t.locked !== undefined && typeof t.locked !== "boolean") return null
  if (t.rot !== undefined && !isNum(t.rot, 360)) return null
  if (t.zoom !== undefined && !(isNum(t.zoom, 50) && (t.zoom as number) > 0))
    return null
  for (const k of LIMITS)
    if (t[k] !== undefined && !(isNum(t[k], 20_000) && (t[k] as number) > 0))
      return null
  for (const flag of ["fillX", "fillY", "abs"] as const)
    if (t[flag] !== undefined && typeof t[flag] !== "boolean") return null
  let pin: Pin | undefined
  if (t.pin !== undefined) {
    const p = t.pin as Record<string, unknown> | null
    if (!p || typeof p !== "object") return null
    if (p.h !== undefined && !PIN_H.includes(p.h as PinH)) return null
    if (p.v !== undefined && !PIN_V.includes(p.v as PinV)) return null
    pin = {
      ...(p.h !== undefined ? { h: p.h as PinH } : {}),
      ...(p.v !== undefined ? { v: p.v as PinV } : {}),
    }
  }
  return {
    ...(t.parent !== undefined ? { parent: t.parent as string } : {}),
    ...(t.order !== undefined ? { order: t.order as number } : {}),
    ...(t.z !== undefined ? { z: t.z as number } : {}),
    ...(t.hidden ? { hidden: true } : {}),
    ...(t.locked ? { locked: true } : {}),
    ...(t.rot ? { rot: t.rot as number } : {}),
    ...(t.zoom && t.zoom !== 1 ? { zoom: t.zoom as number } : {}),
    ...(t.fillX ? { fillX: true } : {}),
    ...(t.fillY ? { fillY: true } : {}),
    ...(t.abs ? { abs: true } : {}),
    ...Object.fromEntries(
      LIMITS.filter((k) => t[k] !== undefined).map((k) => [k, t[k]])
    ),
    ...(pin && (pin.h || pin.v) ? { pin } : {}),
  }
}

// The maths of resizing by a handle (handles.tsx draws the handles and
// follows the pointer): a box by a corner or an edge, and a line by one of
// its ends. Pure, so it's tested without a page.

import type { Pin } from "./nest"

export type Handle = {
  key: string
  /** Which edge it moves on each axis: -1 left / top, 1 right / bottom, 0 none. */
  hx: -1 | 0 | 1
  hy: -1 | 0 | 1
  cursor: string
}

export const BOX_HANDLES: Handle[] = [
  { key: "nw", hx: -1, hy: -1, cursor: "nwse-resize" },
  { key: "ne", hx: 1, hy: -1, cursor: "nesw-resize" },
  { key: "sw", hx: -1, hy: 1, cursor: "nesw-resize" },
  { key: "se", hx: 1, hy: 1, cursor: "nwse-resize" },
  { key: "n", hx: 0, hy: -1, cursor: "ns-resize" },
  { key: "s", hx: 0, hy: 1, cursor: "ns-resize" },
  { key: "w", hx: -1, hy: 0, cursor: "ew-resize" },
  { key: "e", hx: 1, hy: 0, cursor: "ew-resize" },
]
/** Left and right only: a text box's width. */
export const SIDE_HANDLES = BOX_HANDLES.filter((h) => h.hx && !h.hy)

export type BoxRec = { x: number; y: number; w: number; h: number }

/**
 * A layer in a frame as it lands when the frame goes from size `from` to
 * `to`, as its constraints say (Figma's): pinned to an edge it keeps its
 * distance from it, to both it stretches, centred it stays centred, scaled it
 * grows in proportion. Unset is left / top.
 */
export function constrain(
  child: BoxRec,
  from: { w: number; h: number },
  to: { w: number; h: number },
  pin: Pin = {}
): BoxRec {
  const dw = to.w - from.w
  const dh = to.h - from.h
  const sx = from.w > 0 ? to.w / from.w : 1
  const sy = from.h > 0 ? to.h / from.h : 1
  let { x, y, w, h } = child
  switch (pin.h ?? "left") {
    case "right":
      x += dw
      break
    case "both":
      w += dw
      break
    case "center":
      x += dw / 2
      break
    case "scale":
      x *= sx
      w *= sx
      break
  }
  switch (pin.v ?? "top") {
    case "bottom":
      y += dh
      break
    case "both":
      h += dh
      break
    case "center":
      y += dh / 2
      break
    case "scale":
      y *= sy
      h *= sy
      break
  }
  return { x, y, w: Math.max(1, w), h: Math.max(1, h) }
}

/**
 * `from` resized by dragging `handle` by `d`: the opposite edge stays put,
 * or with `centre` the middle does; `ratio` keeps a corner drag in
 * proportion. Never smaller than `min`.
 */
export function resizeBox(
  from: BoxRec,
  handle: Pick<Handle, "hx" | "hy">,
  d: { dx: number; dy: number },
  opts: { ratio?: boolean; centre?: boolean; min?: number } = {}
): BoxRec {
  const k = opts.centre ? 2 : 1
  const min = opts.min ?? 1
  let w = from.w + d.dx * handle.hx * k
  let h = from.h + d.dy * handle.hy * k
  if (opts.ratio && handle.hx && handle.hy && from.w > 0 && from.h > 0) {
    // Follow whichever way the pointer has gone further.
    const r = from.w / from.h
    if (Math.abs(w - from.w) > Math.abs(h - from.h) * r) h = w / r
    else w = h * r
  }
  w = Math.max(min, w)
  h = Math.max(min, h)
  return {
    w,
    h,
    x: opts.centre
      ? from.x + (from.w - w) / 2
      : handle.hx === -1
        ? from.x + from.w - w
        : from.x,
    y: opts.centre
      ? from.y + (from.h - h) / 2
      : handle.hy === -1
        ? from.y + from.h - h
        : from.y,
  }
}

/**
 * `child` as it lands when the box `from` around it is stretched to `to`:
 * every edge keeps its place inside the box, in proportion.
 */
export function scaleInto(from: BoxRec, to: BoxRec, child: BoxRec): BoxRec {
  const sx = from.w > 0 ? to.w / from.w : 1
  const sy = from.h > 0 ? to.h / from.h : 1
  return {
    x: to.x + (child.x - from.x) * sx,
    y: to.y + (child.y - from.y) * sy,
    w: child.w * sx,
    h: child.h * sy,
  }
}

const turn = (x: number, y: number, deg: number) => {
  const a = (deg * Math.PI) / 180
  return {
    x: x * Math.cos(a) - y * Math.sin(a),
    y: x * Math.sin(a) + y * Math.cos(a),
  }
}

/**
 * `from` — an upright box in its container, turned `rot` degrees about its
 * centre — resized by a handle dragged `d` (in the container's units): the
 * edge opposite the handle stays where it is on screen, or with `centre` the
 * middle does. With `rot` 0 it is `resizeBox`.
 */
export function resizeTurned(
  from: BoxRec,
  handle: Pick<Handle, "hx" | "hy">,
  d: { dx: number; dy: number },
  rot: number,
  opts: { ratio?: boolean; centre?: boolean; min?: number } = {}
): BoxRec {
  // The drag in the box's own axes, resized as if upright…
  const local = turn(d.dx, d.dy, -rot)
  const next = resizeBox(from, handle, { dx: local.x, dy: local.y }, opts)
  // …then its centre, which moved along the box's axes, put back on screen.
  const shift = turn(
    next.x + next.w / 2 - (from.x + from.w / 2),
    next.y + next.h / 2 - (from.y + from.h / 2),
    rot
  )
  const cx = from.x + from.w / 2 + shift.x
  const cy = from.y + from.h / 2 + shift.y
  return { x: cx - next.w / 2, y: cy - next.h / 2, w: next.w, h: next.h }
}

/** The angle, in degrees, of the line from `c` to `p` (0 is to the right). */
export const angleFrom = (
  c: { x: number; y: number },
  p: { x: number; y: number }
) => (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI

/** `deg` rounded to the nearest `step`. */
export const snapAngle = (deg: number, step: number) =>
  Math.round(deg / step) * step

/** A turn in degrees as the shortest equivalent, from −180 to 180. */
export const normaliseTurn = (deg: number) => {
  const d = ((((deg + 180) % 360) + 360) % 360) - 180
  return d === -180 ? 180 : d
}

export type LineRec = {
  x: number
  y: number
  w: number
  angle: number
  parent?: string
  item: string | null
}

/**
 * A line dragged by one end: the other end stays where it is. Shift keeps
 * it on 45° steps.
 */
export function moveLineEnd(
  from: Pick<LineRec, "x" | "y" | "w" | "angle">,
  end: "start" | "end",
  d: { dx: number; dy: number },
  straight = false
) {
  const a = (from.angle * Math.PI) / 180
  let sx = from.x
  let sy = from.y
  let ex = from.x + Math.cos(a) * from.w
  let ey = from.y + Math.sin(a) * from.w
  if (end === "start") {
    sx += d.dx
    sy += d.dy
  } else {
    ex += d.dx
    ey += d.dy
  }
  let len = Math.hypot(ex - sx, ey - sy)
  let angle = Math.atan2(ey - sy, ex - sx)
  if (straight) {
    angle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4)
    // The fixed end stays; the dragged one goes onto the step's line.
    if (end === "start") {
      sx = ex - Math.cos(angle) * len
      sy = ey - Math.sin(angle) * len
    }
  }
  len = Math.max(1, len)
  return { x: sx, y: sy, w: len, angle: (angle * 180) / Math.PI }
}

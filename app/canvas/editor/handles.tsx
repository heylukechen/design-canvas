"use client"

// Resize handles on a selected canvas-made element, as Figma draws them:
// squares on the corners, and the edges themselves take a drag. Shift on a
// corner keeps the proportions, ⌥ resizes from the centre, and the edges
// being dragged snap to what's around (snap.ts). A line gets a handle on
// each end instead.

import * as React from "react"
import { createPortal } from "react-dom"

import { originOf } from "./entities"
import {
  type BoxRec,
  type Handle,
  type LineRec,
  angleFrom,
  moveLineEnd,
  normaliseTurn,
  resizeBox,
  resizeTurned,
  snapAngle,
} from "./resize"
import { trackPointer } from "./placed-store"
import { edgeSpacingSnap } from "./spacing"
import {
  collectTargets,
  snapBox,
  snapGuides,
  SNAP_PX,
  toBox,
  toCanvasPoint,
  union,
  type Guide,
} from "./snap"

export { BOX_HANDLES, SIDE_HANDLES } from "./resize"
import { readCamera } from "./tools-store"
import {
  useFrameValue,
  useTrackedRect,
  useTrackedRects,
} from "./use-frame-value"

/**
 * Follow a press on a handle: `apply` gets the new box as the pointer
 * moves, and once more, to save, on release.
 */
export function dragResize(opts: {
  /** What's being resized (several, for a box around a selection). */
  el: HTMLElement | HTMLElement[]
  from: BoxRec
  handle: Handle
  press: { clientX: number; clientY: number }
  apply: (next: BoxRec, save: boolean) => void
  min?: number
  /** The element is turned this many degrees: resize along its own axes. */
  rot?: number
  /** Keep proportions unless Shift is held (an image), not only while it is. */
  lockRatio?: boolean
}) {
  const { el, from, handle, press, apply, min, rot, lockRatio } = opts
  const start = toCanvasPoint(press.clientX, press.clientY)
  const els = Array.isArray(el) ? el : [el]
  const box = union(els.map((e) => toBox(e.getBoundingClientRect())))
  let snapTo: ReturnType<typeof collectTargets> | null = null
  let last = from
  const next = (ev: PointerEvent) => {
    const p = toCanvasPoint(ev.clientX, ev.clientY)
    const d = { dx: p.x - start.x, dy: p.y - start.y }
    const how = {
      ratio: lockRatio ? !ev.shiftKey : ev.shiftKey,
      centre: ev.altKey,
      min,
    }
    let guides: Guide[] = []
    // Plain drags snap the edges being moved; ⌃ / ⌘ turns it off, and a
    // proportional or centred resize is left as the pointer has it.
    // A turned box has no upright edges to catch.
    if (!rot && !how.ratio && !ev.altKey && !ev.ctrlKey && !ev.metaKey) {
      snapTo ??= collectTargets(els)
      const raw = resizeBox(from, handle, d, how)
      const l = box.l + raw.x - from.x
      const t = box.t + raw.y - from.y
      const s = snapBox(
        { l, t, r: l + raw.w, b: t + raw.h },
        snapTo.targets,
        snapTo.lines,
        SNAP_PX / readCamera().z,
        {
          x: handle.hx === 1 ? ["r"] : handle.hx === -1 ? ["l"] : [],
          y: handle.hy === 1 ? ["b"] : handle.hy === -1 ? ["t"] : [],
        }
      )
      // Where no edge caught, the dragged edge catches an equal gap.
      const moved = {
        l: l + (handle.hx === -1 ? s.dx : 0),
        t: t + (handle.hy === -1 ? s.dy : 0),
        r: l + raw.w + (handle.hx === 1 ? s.dx : 0),
        b: t + raw.h + (handle.hy === 1 ? s.dy : 0),
      }
      const sp = edgeSpacingSnap(
        moved,
        snapTo.targets,
        SNAP_PX / readCamera().z,
        handle,
        { x: !s.snappedX, y: !s.snappedY }
      )
      d.dx += s.dx + sp.dx
      d.dy += s.dy + sp.dy
      guides = [...s.guides, ...sp.guides]
    }
    snapGuides.set(guides)
    return rot
      ? resizeTurned(from, handle, d, rot, how)
      : resizeBox(from, handle, d, how)
  }
  trackPointer(
    (ev) => apply((last = next(ev)), false),
    (ev) => {
      const done = ev ? next(ev) : last
      snapGuides.set([])
      apply(done, true)
    }
  )
}

/**
 * Follow a press on the rotate handle: `apply` gets the layer's new turn
 * (degrees) as the pointer moves — Shift keeps it to 15° steps — and once
 * more, to save, on release.
 */
export function dragRotate(opts: {
  el: HTMLElement
  /** The turn it has now. */
  rot: number
  press: { clientX: number; clientY: number }
  apply: (rot: number, save: boolean) => void
}) {
  const { el, rot, press, apply } = opts
  // Turning is about the middle, which the turn doesn't move.
  const r = el.getBoundingClientRect()
  const c = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  const from = angleFrom(c, { x: press.clientX, y: press.clientY })
  let last = rot
  const next = (ev: PointerEvent) => {
    const turned = rot + angleFrom(c, { x: ev.clientX, y: ev.clientY }) - from
    return normaliseTurn(ev.shiftKey ? snapAngle(turned, 15) : turned)
  }
  trackPointer(
    (ev) => apply((last = next(ev)), false),
    (ev) => apply(ev ? next(ev) : last, true)
  )
}

const EDGE = 6
const ROTATE_GAP = 22

/** The handles over `el`, in screen space; `onStart` begins the resize. */
export function BoxHandles({
  el,
  els,
  handles,
  onStart,
  rot,
  onRotate,
}: {
  /** The one element the handles go round, or `els` for a box around several. */
  el?: HTMLElement
  els?: HTMLElement[]
  handles: Handle[]
  onStart: (handle: Handle, e: React.PointerEvent) => void
  /** The element's turn: the handles go round the box as it's turned. */
  rot?: number
  /** Offer a rotate handle above the top edge. */
  onRotate?: (e: React.PointerEvent) => void
}) {
  const one = useTrackedRect(el ?? null)
  const many = useTrackedRects(els ?? [])
  const tracked = els ? many : one
  if (!tracked || (!tracked.width && !tracked.height)) return null
  // A turned box's bounds are bigger than it: draw on its own size, about
  // its middle (the turn doesn't move that), and turn the lot.
  const z = readCamera().z
  const centre = {
    x: tracked.x + tracked.width / 2,
    y: tracked.y + tracked.height / 2,
  }
  const rect =
    rot && el
      ? {
          x: centre.x - (el.offsetWidth * z) / 2,
          y: centre.y - (el.offsetHeight * z) / 2,
          width: el.offsetWidth * z,
          height: el.offsetHeight * z,
        }
      : tracked
  const press = (h: Handle) => (e: React.PointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    onStart(h, e)
  }
  return createPortal(
    <div
      data-edit-ui
      className="pointer-events-none fixed inset-0 z-[47]"
      style={
        rot
          ? {
              transformOrigin: `${centre.x}px ${centre.y}px`,
              transform: `rotate(${rot}deg)`,
            }
          : undefined
      }
      aria-hidden
    >
      {onRotate && (
        <div
          className="pointer-events-auto absolute size-3 rounded-full border border-brand-from bg-background"
          style={{
            left: rect.x + rect.width / 2 - 6,
            top: rect.y - ROTATE_GAP - 6,
            cursor: "grab",
          }}
          onPointerDown={(e) => {
            if (e.button !== 0) return
            e.preventDefault()
            e.stopPropagation()
            onRotate(e)
          }}
        />
      )}
      {/* Edges first, so the corners sit over their ends. */}
      {handles
        .filter((h) => !h.hx !== !h.hy)
        .map((h) => (
          <div
            key={h.key}
            className="pointer-events-auto absolute"
            style={
              h.hx
                ? {
                    left: rect.x + (h.hx === 1 ? rect.width : 0) - EDGE / 2,
                    top: rect.y,
                    width: EDGE,
                    height: rect.height,
                    cursor: h.cursor,
                  }
                : {
                    left: rect.x,
                    top: rect.y + (h.hy === 1 ? rect.height : 0) - EDGE / 2,
                    width: rect.width,
                    height: EDGE,
                    cursor: h.cursor,
                  }
            }
            onPointerDown={press(h)}
          />
        ))}
      {handles
        .filter((h) => h.hx && h.hy)
        .map((h) => (
          <div
            key={h.key}
            className="pointer-events-auto absolute size-2.5 rounded-none border border-brand-from bg-background"
            style={{
              left: rect.x + (h.hx === 1 ? rect.width : 0) - 5,
              top: rect.y + (h.hy === 1 ? rect.height : 0) - 5,
              cursor: h.cursor,
            }}
            onPointerDown={press(h)}
          />
        ))}
    </div>,
    document.body
  )
}

/** A handle on each end of the selected line. */
export function LineHandles({
  line,
  onChange,
}: {
  line: LineRec
  onChange: (
    next: Pick<LineRec, "x" | "y" | "w" | "angle">,
    save: boolean
  ) => void
}) {
  const ends = useFrameValue(() => {
    const o = originOf(line)
    const a = (line.angle * Math.PI) / 180
    const sx = o.left + line.x * o.z
    const sy = o.top + line.y * o.z
    return {
      start: { x: sx, y: sy },
      end: {
        x: sx + Math.cos(a) * line.w * o.z,
        y: sy + Math.sin(a) * line.w * o.z,
      },
    }
  }, [line])
  if (!ends) return null
  const press = (end: "start" | "end") => (e: React.PointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const from = { x: line.x, y: line.y, w: line.w, angle: line.angle }
    const start = toCanvasPoint(e.clientX, e.clientY)
    const next = (ev: PointerEvent) => {
      const p = toCanvasPoint(ev.clientX, ev.clientY)
      return moveLineEnd(
        from,
        end,
        { dx: p.x - start.x, dy: p.y - start.y },
        ev.shiftKey
      )
    }
    let last = from
    trackPointer(
      (ev) => onChange((last = next(ev)), false),
      (ev) => onChange(ev ? next(ev) : last, true)
    )
  }
  return createPortal(
    <div
      data-edit-ui
      className="pointer-events-none fixed inset-0 z-[47]"
      aria-hidden
    >
      {(["start", "end"] as const).map((end) => (
        <div
          key={end}
          className="pointer-events-auto absolute size-2.5 rounded-full border border-brand-from bg-background"
          style={{
            left: ends[end].x - 5,
            top: ends[end].y - 5,
            cursor: "crosshair",
          }}
          onPointerDown={press(end)}
        />
      ))}
    </div>,
    document.body
  )
}

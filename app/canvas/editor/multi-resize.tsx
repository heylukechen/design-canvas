"use client"

// Resizing several things at once, as in Figma: a box with handles goes
// round a selection of more than one element — or round one group — and
// dragging it scales everything inside, each element keeping its place in
// the box. Squares, circles and frames take the new size; a line's ends move;
// a text with a fixed width changes width; an image scales; a group scales
// what's in it. References and auto layouts move but keep their size.
// One drag is one undo step.

import * as React from "react"

import { applyImageSize } from "./canvas-images"
import { pinKids } from "./arrange"
import { editor } from "./editor-store"
import { type Entity, entityOf, originOf, patch } from "./entities"
import { BoxHandles, dragResize } from "./handles"
import { moversOf } from "./move"
import { openStep } from "./placed-history"
import { BOX_HANDLES, type BoxRec, scaleInto } from "./resize"
import type { CanvasShape } from "./shapes-store"
import { toBox, toCanvasPoint, union } from "./snap"
import type { CanvasText } from "./texts-store"
import { ScaleHandles, scalable } from "./scale"
import { tools } from "./tools-store"
import { useFrameValue } from "./use-frame-value"

const PLACED =
  "[data-canvas-shape], [data-canvas-text], [data-canvas-image], [data-canvas-import], [data-canvas-component]"

type Point = { x: number; y: number }
/** One element in the resize: where it started, in canvas units. */
type Node = {
  ent: Entity
  box: BoxRec
  /** A line's two ends. */
  ends?: [Point, Point]
  kids: Node[]
}

const boxOf = (el: HTMLElement): BoxRec => {
  const b = toBox(el.getBoundingClientRect())
  return { x: b.l, y: b.t, w: b.r - b.l, h: b.b - b.t }
}

/** The element and, for a group, everything inside it, as they are now. */
function nodeOf(ent: Entity): Node {
  const rec = ent.rec as CanvasShape
  const line = ent.store === "shape" && rec.kind === "line"
  let ends: Node["ends"]
  if (line) {
    const o = originOf(rec)
    const p0 = toCanvasPoint(o.left + rec.x * o.z, o.top + rec.y * o.z)
    const a = (rec.angle * Math.PI) / 180
    ends = [
      p0,
      { x: p0.x + Math.cos(a) * rec.w, y: p0.y + Math.sin(a) * rec.w },
    ]
  }
  const kids =
    ent.store === "shape" && rec.kind === "group"
      ? [...ent.el.querySelectorAll<HTMLElement>(PLACED)]
          .filter((k) => k.parentElement?.closest(PLACED) === ent.el)
          .flatMap((k) => {
            const e = entityOf(k)
            return e ? [nodeOf(e)] : []
          })
      : []
  return { ent, box: boxOf(ent.el), ends, kids }
}

/** Where the selection's box is: what a drag can scale, or null. */
function resizable() {
  const movers = moversOf(editor.live())
  // The Scale tool takes any selection (a lone frame too), as one box.
  if (tools.designTool === "scale") return scalable(movers) ? movers : null
  // A turned element is sized from the panel (the maths here assumes upright).
  if (!movers.length || editor.editing || movers.some((m) => m.ent.rec.rot))
    return null
  const only = movers[0]!.ent
  const group =
    movers.length === 1 &&
    only.store === "shape" &&
    (only.rec as CanvasShape).kind === "group"
  return movers.length > 1 || group ? movers : null
}

/**
 * Put every node where the box `to` leaves it. `save` false is a live
 * preview; true saves (and an image's size becomes its one edit).
 */
function place(
  nodes: Node[],
  from: BoxRec,
  to: BoxRec,
  parent: Point,
  save: boolean,
  sized: { el: HTMLElement; w: number; h: number; before: BoxRec }[],
  pins: Map<string, (w: number, h: number, save: boolean) => void>
) {
  for (const n of nodes) {
    const { ent } = n
    const next = scaleInto(from, to, n.box)
    const d = { x: next.x - n.box.x, y: next.y - n.box.y }
    const rec = ent.rec
    const at = { x: rec.x + d.x - parent.x, y: rec.y + d.y - parent.y }
    const w = Math.max(1, next.w)
    const h = Math.max(1, next.h)
    if (ent.store === "shape") {
      const s = ent.rec as CanvasShape
      if (s.kind === "line" && n.ends) {
        const sx = to.w / (from.w || 1)
        const sy = to.h / (from.h || 1)
        const map = (p: Point) => ({
          x: to.x + (p.x - from.x) * sx,
          y: to.y + (p.y - from.y) * sy,
        })
        const [p0, p1] = [map(n.ends[0]), map(n.ends[1])]
        patch(
          ent,
          {
            x: rec.x + (p0.x - n.ends[0].x) - parent.x,
            y: rec.y + (p0.y - n.ends[0].y) - parent.y,
            w: Math.max(1, Math.hypot(p1.x - p0.x, p1.y - p0.y)),
            angle: (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI,
          } as Partial<CanvasShape>,
          save
        )
      } else if (s.kind === "group") {
        patch(ent, { ...at, w, h } as Partial<CanvasShape>, save)
        place(n.kids, from, to, d, save, sized, pins)
      } else if (s.auto) {
        // Only a side set to Fixed takes the new size; a hugging one re-flows.
        patch(
          ent,
          {
            ...at,
            ...(s.auto.sizeW === "fixed" ? { w } : {}),
            ...(s.auto.sizeH === "fixed" ? { h } : {}),
          } as Partial<CanvasShape>,
          save
        )
      } else {
        patch(ent, { ...at, w, h } as Partial<CanvasShape>, save)
        // A frame's layers follow it as their constraints say.
        pins.get(ent.rec.id)?.(w, h, save)
      }
    } else if (ent.store === "text") {
      const t = ent.rec as CanvasText
      patch(ent, { ...at, ...(t.w ? { w: Math.max(8, next.w) } : {}) }, save)
    } else if (ent.store === "image") {
      patch(ent, at, save)
      ent.el.style.setProperty("width", `${w}px`)
      ent.el.style.setProperty("height", `${h}px`)
      sized.push({ el: ent.el, w, h, before: n.box })
    } else patch(ent, at, save)
  }
}

/** Handles round the selection's box; mounted with the editor. */
export function MultiResize() {
  const movers = resizable()
  // Re-read as the selection and the page change.
  useFrameValue(() => (resizable() ? 1 : 0))
  if (!movers) return null
  const els = movers.map((m) => m.el)
  if (tools.designTool === "scale")
    return <ScaleHandles roots={movers.map((m) => m.ent)} els={els} />

  const start = (
    handle: (typeof BOX_HANDLES)[number],
    e: React.PointerEvent
  ) => {
    const nodes = movers.map((m) => nodeOf(m.ent))
    const from = union(
      nodes.map((n) => ({
        l: n.box.x,
        t: n.box.y,
        r: n.box.x + n.box.w,
        b: n.box.y + n.box.h,
      }))
    )
    const box: BoxRec = {
      x: from.l,
      y: from.t,
      w: from.r - from.l,
      h: from.b - from.t,
    }
    // Frames' constraints, started now so each layer's place is kept.
    const pins = new Map<
      string,
      (w: number, h: number, save: boolean) => void
    >()
    const frames = (list: Node[]) =>
      list.forEach((n) => {
        if (n.ent.store === "shape")
          pins.set(n.ent.rec.id, pinKids(n.ent.rec.id))
        frames(n.kids)
      })
    frames(nodes)
    const release = openStep()
    dragResize({
      el: els,
      from: box,
      handle,
      press: e,
      min: 8,
      apply: (next, save) => {
        const sized: Parameters<typeof place>[5] = []
        if (!save)
          return void place(
            nodes,
            box,
            next,
            { x: 0, y: 0 },
            false,
            sized,
            pins
          )
        // Saved together: every element's place, the images' sizes, and the
        // undo step they make.
        editor.batch(() => {
          place(nodes, box, next, { x: 0, y: 0 }, true, sized, pins)
          for (const s of sized)
            applyImageSize(s.el, s.w, s.h, { w: s.before.w, h: s.before.h })
          release()
        })
      },
    })
  }

  return <BoxHandles els={els} handles={BOX_HANDLES} onStart={start} />
}

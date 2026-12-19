// The Scale tool (K), as Figma's: drag a corner of the selection and
// everything in it grows in proportion — positions and sizes, but also what
// a plain resize leaves alone: text size and line height, corner radius,
// and an auto layout's gap and padding. A placed library component or a
// reference keeps its own look and is drawn bigger (`zoom`); a turned layer
// scales about its middle. One drag is one undo step.
//
// scale-fields.ts is the maths, pure; startScale reads the page and writes.

import { applyControl, clearRivals } from "./apply-control"
import { siblingsOf } from "./arrange"
import { applyImageSize } from "./canvas-images"
import { CONTROLS, customId } from "./controls"
import { editor } from "./editor-store"
import { type Entity, type Placed, patch } from "./entities"
import { BoxHandles, dragResize } from "./handles"
import { moversOf } from "./move"
import { openStep } from "./placed-history"
import { type BoxRec, type Handle, scaleInto } from "./resize"
import { clamp, round, scaleFields } from "./scale-fields"
import type { CanvasShape } from "./shapes-store"
import { toBox, union } from "./snap"

type Item = {
  ent: Entity
  root: boolean
  /** Its record when the drag began. */
  rec: Placed
  /** Its box on screen, in canvas units, when the drag began. */
  box: BoxRec
  text?: { size: number; lh: number }
  radius?: number
  image?: { w: number; h: number }
  /** Its own size before it is turned (a turned layer's box on screen is bigger). */
  size: { w: number; h: number }
  /** Inline values the preview overwrites, to put back before the edit is saved. */
  inline: [string, string][]
}

const PREVIEWED = ["font-size", "line-height"] as const

function itemOf(ent: Entity, root: boolean): Item {
  const r = toBox(ent.el.getBoundingClientRect())
  const cs = getComputedStyle(ent.el)
  const item: Item = {
    ent,
    root,
    rec: { ...ent.rec },
    box: { x: r.l, y: r.t, w: r.r - r.l, h: r.b - r.t },
    size: { w: ent.el.offsetWidth, h: ent.el.offsetHeight },
    inline: [],
  }
  if (ent.store === "text") {
    const size = parseFloat(cs.fontSize)
    const lh =
      cs.lineHeight === "normal" ? size * 1.2 : parseFloat(cs.lineHeight)
    item.text = { size, lh }
    item.inline = PREVIEWED.map((p) => [p, ent.el.style.getPropertyValue(p)])
  }
  if (ent.store === "shape") {
    const radius = parseFloat(cs.borderTopLeftRadius)
    // "Full" rounding is a huge number: it stays full, not scaled.
    if (radius > 0 && radius < 1000) item.radius = radius
  }
  // An image is sized by its own width and height; a turned one's box is bigger.
  if (ent.store === "image") item.image = { ...item.size }
  return item
}

/** The elements inside a frame or group, all the way down. */
function inside(ent: Entity): Entity[] {
  if (ent.store !== "shape") return []
  const s = ent.rec as CanvasShape
  if (s.kind !== "frame" && s.kind !== "group") return []
  const kids = siblingsOf({ id: "", item: s.item, x: 0, y: 0, parent: s.id })
  return kids.flatMap((k) => [k, ...inside(k)])
}

/** Can this selection be scaled? Anything that can move can (a locked layer isn't in it). */
export function scalable(movers: { ent: Entity }[]) {
  return movers.length > 0 && !editor.editing
}

const textStyle = () => CONTROLS.find((c) => c.control === "text-style")!
const radiusControl = () => CONTROLS.find((c) => c.control === "radius")!

/** What a scale of `roots` reads from the page, and how it places and saves. */
function prepare(roots: Entity[]) {
  const items = roots.flatMap((e) => [
    itemOf(e, true),
    ...inside(e).map((k) => itemOf(k, false)),
  ])
  const box = union(
    items
      .filter((i) => i.root)
      .map((i) => ({
        l: i.box.x,
        t: i.box.y,
        r: i.box.x + i.box.w,
        b: i.box.y + i.box.h,
      }))
  )
  const from: BoxRec = {
    x: box.l,
    y: box.t,
    w: box.r - box.l,
    h: box.b - box.t,
  }
  const release = openStep()

  /** The proportional box the drag leaves, hugging the corner opposite the handle. */
  const target = (next: BoxRec, handle: Handle) => {
    const s = from.w > 0 ? Math.max(0.01, next.w / from.w) : 1
    const w = from.w * s
    const h = from.h * s
    const x =
      next.x +
      (handle.hx === -1 ? next.w - w : handle.hx === 0 ? (next.w - w) / 2 : 0)
    const y =
      next.y +
      (handle.hy === -1 ? next.h - h : handle.hy === 0 ? (next.h - h) / 2 : 0)
    return { to: { x, y, w, h } as BoxRec, s }
  }

  const place = (to: BoxRec, s: number, save: boolean) => {
    for (const it of items) {
      const { ent, rec } = it
      const fields = scaleFields(ent.store, rec, s)
      let at: { x: number; y: number }
      if (it.root) {
        const next = scaleInto(from, to, it.box)
        if (rec.rot) {
          // Turned about its middle: the middle goes where the box puts it
          // and the layer's own size grows about it.
          const dx = next.x + next.w / 2 - (it.box.x + it.box.w / 2)
          const dy = next.y + next.h / 2 - (it.box.y + it.box.h / 2)
          at = {
            x: rec.x + dx - (it.size.w * (s - 1)) / 2,
            y: rec.y + dy - (it.size.h * (s - 1)) / 2,
          }
        } else
          at = {
            x: rec.x + (next.x - it.box.x),
            y: rec.y + (next.y - it.box.y),
          }
        if (ent.store === "image") {
          ent.el.style.setProperty("width", `${it.size.w * s}px`)
          ent.el.style.setProperty("height", `${it.size.h * s}px`)
        }
      } else {
        at = {
          x: clamp(rec.x * s, -1_000_000, 1_000_000),
          y: clamp(rec.y * s, -1_000_000, 1_000_000),
        }
        if (ent.store === "image" && it.image) {
          ent.el.style.setProperty("width", `${it.image.w * s}px`)
          ent.el.style.setProperty("height", `${it.image.h * s}px`)
        }
      }
      patch(ent, { ...at, ...fields } as Partial<Placed>, save)
      // Text grows live; its edit is recorded on release.
      if (it.text) {
        ent.el.style.setProperty("font-size", `${round(it.text.size * s)}px`)
        ent.el.style.setProperty("line-height", `${round(it.text.lh * s)}px`)
      }
    }
  }

  /** Saved: images' sizes, text styles and radii become their ordinary edits. */
  const commit = (s: number) => {
    for (const it of items) {
      const { ent } = it
      if (it.image)
        applyImageSize(ent.el, it.image.w * s, it.image.h * s, it.image)
      if (it.text) {
        // Put the starting inline values back so the edit records from → to.
        for (const [p, v] of it.inline)
          if (v) ent.el.style.setProperty(p, v)
          else ent.el.style.removeProperty(p)
        const size = Math.min(999, Math.max(1, round(it.text.size * s)))
        const lh = round(it.text.lh * s)
        const before = round(it.text.size)
        clearRivals(textStyle(), ent.el)
        editor.apply(
          { "font-size": `${size}px`, "line-height": `${lh}px` },
          {
            control: "text-style",
            label: "Text size",
            from: () => `${before}px`,
            to: `${size}px`,
          },
          [ent.el]
        )
      }
      if (it.radius !== undefined)
        applyControl(
          radiusControl(),
          customId(String(clamp(it.radius * s, 0, 999))),
          [ent.el]
        )
    }
  }

  return { from, release, target, place, commit }
}

/**
 * Follow a press on a corner handle of the selection `roots`. Shift is
 * ignored: scaling is always in proportion.
 */
export function startScale(
  roots: Entity[],
  handle: Handle,
  press: { clientX: number; clientY: number }
) {
  const { from, release, target, place, commit } = prepare(roots)
  dragResize({
    el: roots.map((e) => e.el),
    from,
    handle,
    press,
    lockRatio: true,
    min: 8,
    apply: (next, save) => {
      const { to, s } = target(next, handle)
      if (!save) return void place(to, s, false)
      editor.batch(() => {
        place(to, s, true)
        commit(s)
        release()
      })
    },
  })
}

/**
 * Scale the selection by a number (×0.5, ×2), about its top-left corner, as
 * the tool does by dragging. One undo step. False when nothing can scale.
 */
export function scaleSelectionBy(factor: number) {
  if (!(factor > 0) || !Number.isFinite(factor)) return false
  const movers = moversOf(editor.live())
  if (!scalable(movers)) return false
  const { from, release, place, commit } = prepare(movers.map((m) => m.ent))
  const s = Math.min(50, Math.max(0.01, factor))
  editor.batch(() => {
    place({ x: from.x, y: from.y, w: from.w * s, h: from.h * s }, s, true)
    commit(s)
    release()
  })
  return true
}

const CORNERS: Handle[] = [
  { key: "nw", hx: -1, hy: -1, cursor: "nwse-resize" },
  { key: "ne", hx: 1, hy: -1, cursor: "nesw-resize" },
  { key: "sw", hx: -1, hy: 1, cursor: "nesw-resize" },
  { key: "se", hx: 1, hy: 1, cursor: "nwse-resize" },
]

/** Corner handles round the selection, for the Scale tool. */
export function ScaleHandles({
  roots,
  els,
}: {
  roots: Entity[]
  els: HTMLElement[]
}) {
  return (
    <BoxHandles
      els={els}
      handles={CORNERS}
      onStart={(handle, e) => startScale(roots, handle, e)}
    />
  )
}

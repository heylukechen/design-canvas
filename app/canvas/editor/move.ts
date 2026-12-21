// Moving canvas-made elements with the pointer or the arrow keys, as in
// Figma: the whole selection moves together; edges and centres snap to
// what's around (⌃ or ⌘ held turns that off); Shift keeps the move on one
// axis; and letting go over a frame, a card or the open canvas puts the
// elements there. One drag — or one burst of arrow keys — is one undo step.

import { insertIndex } from "./auto-layout"
import { type Entity, entityOf, flowKids, originOf, patch } from "./entities"
import { editor } from "./editor-store"
import { components } from "./components-store"
import { images } from "./images-store"
import { imports } from "./imports-store"
import { dropTarget, inFlow, whenMounted } from "./nesting"
import { openStep } from "./placed-history"
import { spacingSnap } from "./spacing"
import { trackPointer } from "./placed-store"
import { shapes } from "./shapes-store"
import {
  collectTargets,
  shift,
  snapBox,
  snapGuides,
  SNAP_PX,
  toBox,
  toCanvasPoint,
  union,
  type Guide,
} from "./snap"
import { texts } from "./texts-store"
import { readCamera } from "./tools-store"

/** Something the pointer can move: where it started and how to place it. */
export type Mover = {
  el: HTMLElement
  id: string
  from: { x: number; y: number }
  ent: Entity
  set: (x: number, y: number, save: boolean) => void
}

function moverOf(el: HTMLElement): Mover | null {
  if (el.closest("[data-canvas-locked]")) return null
  const ent = entityOf(el)
  // In an auto layout it has a place in the flow, not a position.
  if (!ent || inFlow(ent.rec)) return null
  return {
    el,
    id: ent.rec.id,
    from: { x: ent.rec.x, y: ent.rec.y },
    ent,
    set: (x, y, save) => patch(ent, { x, y }, save),
  }
}

/**
 * What a move of `els` moves: each one that can move, leaving out any
 * that's inside another (it goes along with its frame or group).
 */
export function moversOf(els: HTMLElement[]): Mover[] {
  return els
    .filter((el) => !els.some((other) => other !== el && other.contains(el)))
    .flatMap((el) => {
      const m = moverOf(el)
      return m ? [m] : []
    })
}

const DRAG_THRESHOLD = 3

/**
 * Drag `els` from a press. Nothing moves until the pointer has gone a few
 * px; a press let go before that is a click (`onClick`). False when none
 * of them can move.
 */
export function startMove(
  els: HTMLElement[],
  press: { clientX: number; clientY: number },
  opts: { onClick?: () => void } = {}
) {
  const movers = moversOf(els)
  if (!movers.length) return false
  const moving = movers.map((m) => m.el)
  const start = toCanvasPoint(press.clientX, press.clientY)
  const box = union(moving.map((el) => toBox(el.getBoundingClientRect())))
  let snapTo: ReturnType<typeof collectTargets> | null = null
  let moved = false
  let last = { dx: 0, dy: 0 }
  let hovering = false
  // The move, and landing in another frame, are one undo step.
  const release = openStep()

  const delta = (ev: PointerEvent) => {
    const p = toCanvasPoint(ev.clientX, ev.clientY)
    let dx = p.x - start.x
    let dy = p.y - start.y
    // Shift: along one axis only, whichever the pointer has gone further.
    const lock = ev.shiftKey ? (Math.abs(dx) > Math.abs(dy) ? "x" : "y") : null
    if (lock === "x") dy = 0
    if (lock === "y") dx = 0
    let guides: Guide[] = []
    if (!ev.ctrlKey && !ev.metaKey) {
      snapTo ??= collectTargets(moving)
      const s = snapBox(
        shift(box, dx, dy),
        snapTo.targets,
        snapTo.lines,
        SNAP_PX / readCamera().z,
        {
          ...(lock === "x" ? { y: [] } : {}),
          ...(lock === "y" ? { x: [] } : {}),
        }
      )
      dx += s.dx
      dy += s.dy
      guides = s.guides
      // Where no edge caught, catch an equal gap to what's beside it.
      const tol = SNAP_PX / readCamera().z
      const sp = spacingSnap(shift(box, dx, dy), snapTo.targets, tol, {
        x: !s.snappedX && lock !== "y",
        y: !s.snappedY && lock !== "x",
      })
      dx += sp.dx
      dy += sp.dy
      guides = [...guides, ...sp.guides]
    }
    return { dx, dy, guides }
  }

  trackPointer(
    (ev) => {
      if (
        !moved &&
        Math.hypot(ev.clientX - press.clientX, ev.clientY - press.clientY) <
          DRAG_THRESHOLD
      )
        return
      moved = true
      const d = delta(ev)
      last = d
      for (const m of movers) m.set(m.from.x + d.dx, m.from.y + d.dy, false)
      snapGuides.set(d.guides)
      // Show the frame it would land in.
      const into = landing(movers, ev)
      if (into || hovering) editor.hover(into)
      hovering = !!into
    },
    (ev) => {
      snapGuides.set([])
      if (hovering) editor.hover(null)
      if (!moved) {
        release()
        opts.onClick?.()
        return
      }
      const d = ev ? delta(ev) : last
      for (const m of movers) m.set(m.from.x + d.dx, m.from.y + d.dy, true)
      if (ev) land(movers, ev)
      release()
    }
  )
  return true
}

const frameElement = (id: string) =>
  document.querySelector<HTMLElement>(`[data-canvas-shape="${CSS.escape(id)}"]`)

const sameHome = (
  rec: { item: string | null; parent?: string },
  t: { item: string | null; parent?: string }
) => rec.item === t.item && (rec.parent ?? null) === (t.parent ?? null)

/** The frame the drag would drop into, when that's a change. */
function landing(movers: Mover[], ev: PointerEvent) {
  const first = movers[0]!.ent
  const t: { item: string | null; parent?: string } = dropTarget(
    ev.clientX,
    ev.clientY,
    movers.map((m) => m.el)
  )
  return t.parent && !sameHome(first.rec, t) ? frameElement(t.parent) : null
}

/**
 * Put what was dragged where the pointer let go — into the frame there,
 * onto the card, or loose on the canvas — keeping it where it is on screen.
 */
function land(movers: Mover[], ev: PointerEvent) {
  const t: {
    item: string | null
    parent?: string
    x: number
    y: number
    order?: number
  } = dropTarget(
    ev.clientX,
    ev.clientY,
    movers.map((m) => m.el)
  )
  // Into an auto layout it goes where the pointer is among the layers there
  // (past each one whose middle it has passed), the rest making room.
  let slot = -1
  const leaving = movers.filter((m) => {
    const now = entityOf(m.el)
    return now && !sameHome(now.rec, t)
  })
  if (t.parent && t.order !== undefined && leaving.length) {
    const frame = frameElement(t.parent)
    const row = frame?.getAttribute("data-auto") === "row"
    const kids = flowKids(t.parent)
    const mids = kids.map((k) => {
      const r = k.el.getBoundingClientRect()
      return row ? r.left + r.width / 2 : r.top + r.height / 2
    })
    slot = insertIndex(mids, row ? ev.clientX : ev.clientY)
    kids.forEach((k, i) => {
      const order = i < slot ? i : i + leaving.length
      if ((k.rec.order ?? 0) !== order) patch(k, { order }, true)
    })
  }
  let placed = 0
  let changed = false
  for (const m of movers) {
    const now = entityOf(m.el)
    if (!now || sameHome(now.rec, t)) continue
    // The pointer in the old container's units: the element keeps its
    // offset from it in the new one.
    const o = originOf(now.rec)
    patch(now, {
      item: t.item,
      parent: t.parent,
      x: t.x + now.rec.x - (ev.clientX - o.left) / o.z,
      y: t.y + now.rec.y - (ev.clientY - o.top) / o.z,
      order: slot >= 0 ? slot + placed++ : t.order,
    })
    if (now.rec.item !== t.item) carry(now.rec.id, t.item)
    changed = true
  }
  // They render into their new home, as new elements: select those.
  if (changed)
    void whenMounted(movers.map((m) => m.id)).then((els) =>
      editor.setSelection(els)
    )
}

/** What's inside a frame goes to the same card (or off it) as the frame. */
export function carry(parent: string, item: string | null) {
  for (const s of shapes.list.filter((s) => s.parent === parent)) {
    shapes.update(s.id, { item }, true)
    carry(s.id, item)
  }
  for (const t of texts.list.filter((t) => t.parent === parent))
    texts.update(t.id, { item }, true)
  for (const i of images.list.filter((i) => i.parent === parent))
    images.update(i.id, { item }, true)
  for (const r of imports.list.filter((r) => r.parent === parent))
    imports.update(r.id, { item }, true)
  for (const c of components.list.filter((c) => c.parent === parent))
    components.update(c.id, { item }, true)
}

let endNudge: (() => void) | null = null
let nudgeTimer: ReturnType<typeof setTimeout> | undefined

/** Close the undo step a burst of arrow keys is building (before an undo). */
export function flushNudge() {
  clearTimeout(nudgeTimer)
  endNudge?.()
  endNudge = null
}

/**
 * Arrow keys: move the selection by `dx`, `dy` canvas px. Presses in quick
 * succession are one undo step. False when nothing selected can move.
 */
export function nudgeSelection(dx: number, dy: number) {
  const movers = moversOf(editor.live())
  if (!movers.length) return false
  endNudge ??= openStep()
  clearTimeout(nudgeTimer)
  nudgeTimer = setTimeout(flushNudge, 600)
  for (const m of movers) m.set(m.from.x + dx, m.from.y + dy, true)
  return true
}

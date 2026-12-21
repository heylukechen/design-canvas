// Arranging canvas-made elements, as Figma does: Group selection (⌘G),
// Frame selection (⌥⌘G), Add auto layout (⇧A), Ungroup (⇧⌘G), Remove auto
// layout (⇧⌥A), Bring to front (]) and Send to back ([). It works on what was
// made on the canvas — shapes, texts, images, and references (copies of a
// card's elements) — since a card's own elements come from code; copy one
// out (⌥-drag) to arrange the copy, or ask Claude to regroup the original.
//
// A group or frame is a shape (canvas-shapes.tsx); the elements in it name it
// as their parent and keep x / y relative to it, or an order in its flow when
// it has auto layout.

import { applyImageSize, removeImage } from "./canvas-images"
import { removeComponent } from "./canvas-components"
import { removeImport } from "./canvas-imports"
import { dropTarget, inFlow, whenMounted } from "./nesting"
import { removeShape } from "./canvas-shapes"
import {
  type AutoLayout,
  type CanvasShape,
  shapes,
  shapeSrc,
} from "./shapes-store"
import { removeText } from "./canvas-texts"
import { texts } from "./texts-store"
import { editor } from "./editor-store"
import {
  type Entity,
  entityOf,
  flowKids,
  originOf,
  patch,
  type Placed,
  placedImport,
} from "./entities"
import { components } from "./components-store"
import { images } from "./images-store"
import { imports } from "./imports-store"
import { notify } from "./notice"
import { openStep } from "./placed-history"
import { trackPointer } from "./placed-store"
import { carry, startMove } from "./move"
import { constrain, type BoxRec } from "./resize"
import { restackPlan } from "./stack"
import { readCamera } from "./tools-store"

export { entityOf, originOf, patch, type Entity, type Placed }

/**
 * Drag an element to a new place in its auto layout frame, as in Figma:
 * the element itself stays in the flow, and each time the pointer passes a
 * sibling's middle the stack reorders. Saved once, on release.
 */
export function reorderByDrag(
  el: HTMLElement,
  e: { clientX: number; clientY: number }
) {
  const me = entityOf(el)
  const frame = el.parentElement
  if (!me || !frame?.hasAttribute("data-auto")) return
  const row = frame.getAttribute("data-auto") === "row"
  const siblings = siblingsOf(me.rec).filter(
    (s) => s.rec.id !== me.rec.id && !s.rec.abs
  )
  const byOrder = (a: Entity, b: Entity) =>
    (a.rec.order ?? 0) - (b.rec.order ?? 0)
  let last = -1
  const place = (ev: { clientX: number; clientY: number }, save: boolean) => {
    const others = [...siblings].sort(byOrder)
    const pos = row ? ev.clientX : ev.clientY
    // My new index: past every sibling whose middle I've crossed.
    const index = others.filter((s) => {
      const r = s.el.getBoundingClientRect()
      return (row ? r.left + r.width / 2 : r.top + r.height / 2) < pos
    }).length
    if (index === last && !save) return
    last = index
    const next = [...others]
    next.splice(index, 0, me)
    next.forEach((s, i) => {
      if ((s.rec.order ?? 0) !== i || save) patch(s, { order: i }, save)
    })
  }
  place(e, false)
  const stop = trackPointer(
    (ev) => {
      // Far enough outside the frame, the layer leaves it: the drag carries
      // on as an ordinary move, and lands where it's let go.
      const box = frame.getBoundingClientRect()
      const away = 12
      if (
        ev.clientX < box.left - away ||
        ev.clientX > box.right + away ||
        ev.clientY < box.top - away ||
        ev.clientY > box.bottom + away
      ) {
        stop()
        leaveFlow(me, ev)
        return
      }
      place(ev, false)
    },
    (ev) => place(ev ?? e, true)
  )
}

/** Take a layer out of its auto layout where it is, and keep dragging it. */
function leaveFlow(me: Entity, ev: PointerEvent) {
  const t = dropTarget(ev.clientX, ev.clientY, [me.el])
  const r = me.el.getBoundingClientRect()
  const o = originOf({ item: t.item, parent: t.parent })
  patch(me, {
    item: t.item,
    parent: t.parent,
    x: (r.left - o.left) / o.z,
    y: (r.top - o.top) / o.z,
    order: undefined,
  })
  if (me.rec.item !== t.item) carry(me.rec.id, t.item)
  // Let go before it has remounted: it just stays where it landed.
  let released = false
  const up = () => (released = true)
  window.addEventListener("pointerup", up, { once: true })
  window.addEventListener("pointercancel", up, { once: true })
  void whenMounted([me.rec.id]).then((els) => {
    window.removeEventListener("pointerup", up)
    window.removeEventListener("pointercancel", up)
    editor.setSelection(els)
    // The pointer is still down: the move picks up from here.
    if (!released) startMove(els, ev)
  })
}

/** Every canvas-made element in the same card or frame as `rec`. */
export function siblingsOf(rec: Placed): Entity[] {
  const same = (r: Placed) =>
    r.item === rec.item && (r.parent ?? null) === (rec.parent ?? null)
  const find = (store: Entity["store"], attr: string, list: Placed[]) =>
    list.filter(same).flatMap((r) => {
      const el = document.querySelector<HTMLElement>(
        `[${attr}="${CSS.escape(r.id)}"]`
      )
      return el ? [{ store, el, rec: r }] : []
    })
  return [
    ...find("shape", "data-canvas-shape", shapes.list),
    ...find("text", "data-canvas-text", texts.list),
    ...find("image", "data-canvas-image", images.list),
    ...find("component", "data-canvas-component", components.list),
    ...find(
      "import",
      "data-canvas-import",
      imports.list.flatMap((r) => placedImport(r) ?? [])
    ),
  ]
}

/** Where `e` is now, in its container's units (from the page for a flow item). */
function placeOf(e: Entity) {
  if (!inFlow(e.rec)) return { x: e.rec.x, y: e.rec.y }
  const o = originOf(e.rec)
  const r = e.el.getBoundingClientRect()
  return { x: (r.left - o.left) / o.z, y: (r.top - o.top) / o.z }
}

const NOT_MADE_HERE =
  "A card's own elements come from code, so they can't be grouped or stacked here. ⌥-drag one out to make a copy you can arrange, or change the original in code."

/** The selection as canvas-made elements, or why it can't be arranged. */
function selection(): [Entity, ...Entity[]] | string {
  const sel = editor.live()
  if (!sel.length) return "Select something first."
  const ents = sel.map(entityOf)
  if (ents.some((e) => !e)) return NOT_MADE_HERE
  const list = ents as [Entity, ...Entity[]]
  const key = (r: Placed) => `${r.item ?? ""}|${r.parent ?? ""}`
  if (new Set(list.map((e) => key(e.rec))).size > 1)
    return "Select elements in the same card or frame."
  return list
}

/** What the menu can offer for the current selection. */
export function arrangeState() {
  const sel = selection()
  const list = typeof sel === "string" ? [] : sel
  const containers = list.filter(
    (e) =>
      e.store === "shape" &&
      ["group", "frame"].includes((e.rec as CanvasShape).kind)
  )
  return {
    reason: typeof sel === "string" ? sel : null,
    canWrap: list.length > 0,
    canUngroup: containers.length > 0,
    hasAuto: containers.some((e) => !!(e.rec as CanvasShape).auto),
    canDelete: editor.live().length > 0,
  }
}

/** Select these placed elements once they've mounted (they may have moved). */
export const selectWhenMounted = (ids: string[]) =>
  void whenMounted(ids).then((els) => {
    editor.setSelection(els)
  })

/** Auto layout from where things sit: a column if they stack, else a row. */
function autoFor(list: Entity[]): { auto: AutoLayout; order: Entity[] } {
  const o = list[0] ? originOf(list[0].rec) : { left: 0, top: 0, z: 1 }
  const boxes = list.map((e) => {
    const r = e.el.getBoundingClientRect()
    return {
      e,
      x: (r.left - o.left) / o.z,
      y: (r.top - o.top) / o.z,
      w: r.width / o.z,
      h: r.height / o.z,
    }
  })
  const span = (k: "x" | "y") =>
    Math.max(...boxes.map((b) => b[k])) - Math.min(...boxes.map((b) => b[k]))
  const dir = span("y") > span("x") ? "column" : "row"
  const along = dir === "column" ? "y" : "x"
  const size = dir === "column" ? "h" : "w"
  boxes.sort((a, b) => a[along] - b[along])
  const gaps = boxes
    .slice(1)
    .map((b, i) => b[along] - (boxes[i]![along] + boxes[i]![size]))
  const gap = gaps.length
    ? Math.max(0, Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length))
    : 0
  return { auto: { dir, gap, pad: 0 }, order: boxes.map((b) => b.e) }
}

/** Room a section leaves round what it's made from, in canvas px. */
const SECTION_PAD = 40

/**
 * Wrap the selection in a group (⌘G), a frame (⌥⌘G) or an auto layout frame
 * (⇧A). ⇧A on one frame or group gives that one auto layout instead.
 */
export function wrapSelection(kind: "group" | "frame" | "auto" | "section") {
  const sel = selection()
  if (typeof sel === "string") return notify(sel)
  if (kind === "auto" && sel.length === 1) {
    const only = sel[0].rec as CanvasShape
    if (sel[0].store === "shape" && ["frame", "group"].includes(only.kind)) {
      addAutoLayout(only)
      return
    }
  }
  const first = sel[0].rec
  if (sel.some((e) => e.el.hasAttribute("data-section")))
    return notify("A section can't go inside a frame, group or section.")
  // A section is an area on the canvas, not something inside a frame.
  if (kind === "section" && first.parent)
    return notify("A section goes on the canvas, not inside a frame.")
  const pad = kind === "section" ? SECTION_PAD : 0
  const o = originOf(first)
  const rects = sel.map((e) => e.el.getBoundingClientRect())
  const left = Math.min(...rects.map((r) => r.left))
  const top = Math.min(...rects.map((r) => r.top))
  const right = Math.max(...rects.map((r) => r.right))
  const bottom = Math.max(...rects.map((r) => r.bottom))
  const gx = (left - o.left) / o.z - pad
  const gy = (top - o.top) / o.z - pad
  const layout = kind === "auto" ? autoFor(sel) : null
  const orders = sel.map((e) => e.rec.order).filter((n) => n !== undefined)
  const id = shapes.add({
    kind: kind === "group" ? "group" : "frame",
    item: first.item,
    ...(first.parent ? { parent: first.parent } : {}),
    // In a flow, the new frame takes the first one's place.
    ...(orders.length ? { order: Math.min(...(orders as number[])) } : {}),
    x: gx,
    y: gy,
    w: (right - left) / o.z + pad * 2,
    h: (bottom - top) / o.z + pad * 2,
    angle: 0,
    ...(kind === "section" ? { section: true as const } : {}),
    ...(layout ? { auto: layout.auto } : {}),
  })
  // Full: the store has said so; nothing moves.
  if (!id) return
  const ordered = layout ? layout.order : sel
  ordered.forEach((e, i) => {
    const at = placeOf(e)
    patch(e, {
      parent: id,
      x: at.x - gx,
      y: at.y - gy,
      order: layout ? i : undefined,
    })
  })
  selectWhenMounted([id])
}

function childrenOf(id: string): Entity[] {
  const probe: Placed = { id: "", item: null, x: 0, y: 0, parent: id }
  const frame = shapes.list.find((s) => s.id === id)
  if (frame) probe.item = frame.item
  return siblingsOf(probe)
}

function addAutoLayout(frame: CanvasShape) {
  const kids = childrenOf(frame.id)
  const { auto, order } = autoFor(kids)
  order.forEach((e, i) => patch(e, { order: i }))
  shapes.update(
    frame.id,
    { auto, ...(frame.kind === "group" ? { kind: "frame" as const } : {}) },
    true
  )
  notify(null)
}

/**
 * "Ignore auto layout": a layer in a flow stays where it is on screen and
 * leaves the flow (it's then placed by x / y); turned off it rejoins at the
 * end.
 */
export function setIgnoreAuto(e: Entity, on: boolean) {
  if (on) {
    const at = placeOf(e)
    patch(e, { abs: true, x: at.x, y: at.y, order: undefined })
    return
  }
  const kids = e.rec.parent ? flowKids(e.rec.parent) : []
  const next = Math.max(-1, ...kids.map((k) => k.rec.order ?? 0)) + 1
  patch(e, { abs: undefined, order: next })
}

/** ⇧⌥A: back to fixed positions, where the flow had put them. */
export function removeAutoLayout() {
  const sel = selection()
  if (typeof sel === "string") return notify(sel)
  for (const e of sel) {
    const frame = e.rec as CanvasShape
    if (e.store !== "shape" || !frame.auto) continue
    const z = readCamera().z
    const fr = e.el.getBoundingClientRect()
    for (const kid of childrenOf(frame.id)) {
      const at = placeOf(kid)
      patch(kid, { x: at.x, y: at.y, order: undefined })
    }
    shapes.update(
      frame.id,
      { auto: undefined, w: fr.width / z, h: fr.height / z },
      true
    )
  }
}

/** ⇧⌘G: take the selected groups and frames apart, keeping where things sit. */
export function ungroupSelection() {
  const sel = selection()
  if (typeof sel === "string") return notify(sel)
  const freed: string[] = []
  for (const e of sel) {
    const frame = e.rec as CanvasShape
    if (e.store !== "shape" || !["group", "frame"].includes(frame.kind))
      continue
    const at = placeOf(e)
    for (const kid of childrenOf(frame.id)) {
      const k = placeOf(kid)
      patch(kid, {
        parent: frame.parent,
        x: at.x + k.x,
        y: at.y + k.y,
        order: inFlow(frame) ? frame.order : undefined,
      })
      freed.push(kid.rec.id)
    }
    editor.forget(shapeSrc(frame.id))
    shapes.remove(frame.id)
  }
  if (!freed.length) return notify("Select a group or frame to ungroup.")
  selectWhenMounted(freed)
}

/** ] and [: stack above or below the rest of its card or frame. */
export function restack(to: "front" | "back") {
  const sel = selection()
  if (typeof sel === "string") return notify(sel)
  const others = siblingsOf(sel[0].rec).filter(
    (s) => !sel.some((e) => e.rec.id === s.rec.id)
  )
  const zs = others.map((s) => s.rec.z ?? 1)
  if (to === "front") {
    const top = Math.max(1, ...zs)
    sel.forEach((e, i) => patch(e, { z: top + 1 + i }))
  } else {
    // Below everything, but still above the card's own content (z 1).
    others.forEach((s) => patch(s, { z: (s.rec.z ?? 1) + sel.length }))
    sel.forEach((e, i) => patch(e, { z: 1 + i }))
  }
}

/** Delete everything selected that can be (canvas-made and references). */
export function deleteSelection() {
  for (const el of [...editor.live()]) {
    if (
      !removeText(el) &&
      !removeImage(el) &&
      !removeShape(el) &&
      !removeComponent(el)
    )
      removeImport(el)
  }
}

const PLACED =
  "[data-canvas-shape], [data-canvas-text], [data-canvas-image], [data-canvas-import], [data-canvas-component]"

/**
 * ⌘A, as in Figma: everything beside the selection — the layers of its
 * frame, or what's on its card — and with nothing selected, everything at
 * the top level of the canvas and its cards. Locked and hidden layers stay
 * out.
 */
export function selectAllPlaced() {
  const first = editor
    .live()
    .map(entityOf)
    .find((e) => e)
  const all = [...document.querySelectorAll<HTMLElement>(PLACED)].filter(
    (el) => !el.closest("[data-canvas-locked], [data-canvas-hidden]")
  )
  const holder = (el: HTMLElement) => el.parentElement?.closest(PLACED)
  const els = first?.rec.parent
    ? all.filter(
        (el) =>
          holder(el)?.getAttribute("data-canvas-shape") === first.rec.parent
      )
    : all.filter(
        (el) =>
          !holder(el) &&
          (!first ||
            (el
              .closest("[data-canvas-item]")
              ?.getAttribute("data-canvas-item") ?? null) === first.rec.item)
      )
  editor.setSelection(els)
}

/** Whether the selection's canvas-made elements are all hidden / locked. */
export function layerState() {
  const ents = editor
    .live()
    .map(entityOf)
    .filter((e): e is Entity => !!e)
  return {
    can: ents.length > 0,
    hidden: ents.length > 0 && ents.every((e) => e.rec.hidden),
    locked: ents.length > 0 && ents.every((e) => e.rec.locked),
  }
}

/** ⇧⌘H: hide the selection, or show it when all of it is hidden. */
export function toggleHidden(els: HTMLElement[] = editor.live()) {
  const ents = els.map(entityOf).filter((e): e is Entity => !!e)
  if (!ents.length) return notify(NOT_MADE_HERE_STATE)
  const on = !ents.every((e) => e.rec.hidden)
  ents.forEach((e) => patch(e, { hidden: on || undefined }))
}

/** ⇧⌘L: lock the selection, or unlock it when all of it is locked. */
export function toggleLocked(els: HTMLElement[] = editor.live()) {
  const ents = els.map(entityOf).filter((e): e is Entity => !!e)
  if (!ents.length) return notify(NOT_MADE_HERE_STATE)
  const on = !ents.every((e) => e.rec.locked)
  ents.forEach((e) => patch(e, { locked: on || undefined }))
}

const NOT_MADE_HERE_STATE =
  "Only elements added on the canvas can be hidden or locked — a card's own elements come from code."

/**
 * Tab / ⇧Tab, as in Figma: the next or previous layer beside the selection
 * (same frame or card), wrapping round. Locked and hidden layers are skipped.
 * False when nothing is selected, so Tab keeps its usual job.
 */
export function selectSibling(step: 1 | -1) {
  const el = editor.live()[0]
  if (!el) return false
  const holder = el.parentElement?.closest("[data-src]") ?? null
  const card = el.closest("[data-canvas-item]")
  const free = el.closest("[data-canvas-free]")
  const all = [...document.querySelectorAll<HTMLElement>("[data-src]")]
  const siblings = all.filter(
    (x) =>
      (x.parentElement?.closest("[data-src]") ?? null) === holder &&
      x.closest("[data-canvas-item]") === card &&
      (free ? x.closest("[data-canvas-free]") !== null : true) &&
      !x.closest("[data-canvas-locked], [data-canvas-hidden]")
  )
  const at = siblings.indexOf(el)
  // Nowhere to go: Tab keeps its usual job.
  if (at < 0 || siblings.length < 2) return false
  editor.select(siblings[(at + step + siblings.length) % siblings.length]!)
  return true
}

/**
 * Layers in the order Layers lists them, top first: highest stacking, then the
 * later-made; inside an auto layout (`flow`) the order of its flow.
 */
export function sortLayers<T extends { el: HTMLElement; rec: Placed }>(
  list: T[],
  flow: boolean
): T[] {
  return [...list].sort((a, b) =>
    flow
      ? (a.rec.order ?? 0) - (b.rec.order ?? 0)
      : (b.rec.z ?? 1) - (a.rec.z ?? 1) ||
        (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING
          ? 1
          : -1)
  )
}

/** Where layers can go: a card (or the canvas) and, inside it, a frame or group. */
export type Home = { item: string | null; parent?: string }

/** The ids of the canvas-made layers in `home`, top first. */
export function layerIds(home: Home) {
  const probe: Placed = { id: "", item: home.item, x: 0, y: 0 }
  if (home.parent) probe.parent = home.parent
  const flow = !!home.parent && !!shapes.get(home.parent)?.auto
  return sortLayers(siblingsOf(probe), flow).map((e) => e.rec.id)
}

/**
 * Drag layers in Layers: into `target` (a card, the canvas or a frame), just
 * above the layer `beforeId` (the bottom when null). Whatever changes home
 * stays where it is on screen. One undo step.
 */
export function moveLayers(
  els: HTMLElement[],
  target: Home,
  beforeId: string | null
) {
  const ents = els.map(entityOf).filter((e): e is Entity => !!e)
  const moving = ents.filter(
    (e) => !ents.some((o) => o !== e && o.el.contains(e.el))
  )
  if (!moving.length) return
  const frame = target.parent
    ? document.querySelector<HTMLElement>(
        `[data-canvas-shape="${CSS.escape(target.parent)}"]`
      )
    : null
  if (frame && moving.some((e) => e.el === frame || e.el.contains(frame)))
    return notify("A layer can't go inside itself.")
  if (target.parent && moving.some((e) => e.el.hasAttribute("data-section")))
    return notify("A section goes on the canvas, not inside a frame.")

  const release = openStep()
  const probe: Placed = { id: "", item: target.item, x: 0, y: 0 }
  if (target.parent) probe.parent = target.parent
  const beside = siblingsOf(probe)
  const existing = layerIds(target)
  const o = originOf(probe)
  for (const e of moving) {
    const same =
      e.rec.item === target.item &&
      (e.rec.parent ?? null) === (target.parent ?? null)
    if (same) continue
    const r = e.el.getBoundingClientRect()
    patch(e, {
      item: target.item,
      parent: target.parent,
      x: (r.left - o.left) / o.z,
      y: (r.top - o.top) / o.z,
      order: undefined,
    })
    if (e.rec.item !== target.item) carry(e.rec.id, target.item)
  }
  // Stacking for the whole container, so the list and the canvas agree.
  const flow = !!target.parent && !!shapes.get(target.parent)?.auto
  const plan = restackPlan(
    existing,
    moving.map((e) => e.rec.id),
    beforeId
  )
  const byId = new Map([...beside, ...moving].map((e) => [e.rec.id, e]))
  plan.forEach((id, i) => {
    const e = byId.get(id)
    if (e)
      patch(
        e,
        flow
          ? { order: i, z: undefined }
          : { z: plan.length - i, order: undefined }
      )
  })
  release()
  selectWhenMounted(moving.map((e) => e.rec.id))
}

/**
 * What a frame's layers do when the frame is resized, as their constraints
 * say (Figma's). Call this when a resize starts, so each layer's starting
 * place is kept and a drag doesn't pile up rounding; the function it returns
 * takes the frame's new size (`save` false while dragging). A frame with auto
 * layout has nothing to pin: its layers flow.
 */
export function pinKids(frameId: string) {
  const frame = shapes.get(frameId)
  if (!frame || frame.auto) return () => {}
  const from = { w: frame.w, h: frame.h }
  const kids = childrenOf(frameId).map((e) => {
    const rec = e.rec as Placed & { w?: number; h?: number; kind?: string }
    const shape = e.store === "shape" ? (e.rec as CanvasShape) : null
    // Which of these a frame size change may resize: only plain boxes.
    const sizes =
      e.store === "image" ||
      (shape !== null &&
        ["rect", "ellipse", "frame"].includes(shape.kind) &&
        !shape.auto)
    const box: BoxRec =
      e.store === "image"
        ? { x: rec.x, y: rec.y, w: e.el.offsetWidth, h: e.el.offsetHeight }
        : { x: rec.x, y: rec.y, w: rec.w ?? 0, h: rec.h ?? 0 }
    return { e, box, sizes, pin: e.rec.pin, text: e.store === "text" }
  })
  return (w: number, h: number, save: boolean) => {
    const sized: { el: HTMLElement; w: number; h: number; before: BoxRec }[] =
      []
    for (const k of kids) {
      if (!k.e.rec.pin) continue
      const next = constrain(k.box, from, { w, h }, k.pin)
      const p: Partial<Placed> & { w?: number; h?: number } = {
        x: next.x,
        y: next.y,
      }
      if (k.sizes && k.e.store !== "image") {
        p.w = next.w
        p.h = next.h
      } else if (k.text && k.box.w) p.w = Math.max(8, next.w)
      patch(k.e, p, save)
      if (k.e.store === "image") {
        k.e.el.style.setProperty("width", `${next.w}px`)
        k.e.el.style.setProperty("height", `${next.h}px`)
        sized.push({ el: k.e.el, w: next.w, h: next.h, before: k.box })
      }
    }
    if (save)
      for (const s of sized)
        applyImageSize(s.el, s.w, s.h, { w: s.before.w, h: s.before.h })
  }
}

/** Set a frame's size (and where it is) from the panel, its layers following. */
export function resizeFrameTo(id: string, to: Partial<BoxRec>) {
  const frame = shapes.get(id)
  if (!frame) return
  const release = openStep()
  const pin = pinKids(id)
  editor.batch(() => {
    shapes.update(id, to, true)
    const now = shapes.get(id)!
    pin(now.w, now.h, true)
    release()
  })
}

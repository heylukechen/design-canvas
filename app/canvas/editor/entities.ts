// A canvas-made element as the editor handles it: which store keeps it, its
// element on the page and its record — plus the two things everything that
// moves one needs: patching its record and finding where its x / y count
// from. Only the stores are imported here, so the layers, the arranging
// code and the pointer tools can all use it without import cycles.

import { components } from "./components-store"
import { images } from "./images-store"
import { type CanvasImport, imports } from "./imports-store"
import type { Nest } from "./nest"
import { type CanvasShape, shapes } from "./shapes-store"
import { texts } from "./texts-store"
import { readCamera } from "./tools-store"

export type Placed = Nest & {
  id: string
  item: string | null
  x: number
  y: number
}
export type Entity = {
  store: "shape" | "text" | "image" | "import" | "component"
  el: HTMLElement
  rec: Placed
}

/**
 * A reference as a placed record: on the canvas unless it says otherwise.
 * Null until it has a position (one that has just arrived).
 */
export function placedImport(r: CanvasImport): (CanvasImport & Placed) | null {
  if (r.x === undefined || r.y === undefined) return null
  return { ...r, item: r.item ?? null, x: r.x, y: r.y }
}

export function entityOf(el: HTMLElement): Entity | null {
  const sid = el.getAttribute("data-canvas-shape")
  const tid = el.getAttribute("data-canvas-text")
  const iid = el.getAttribute("data-canvas-image")
  const rid = el.getAttribute("data-canvas-import")
  const cid = el.getAttribute("data-canvas-component")
  const ref = rid ? imports.get(rid) : undefined
  const rec =
    (sid && shapes.list.find((s) => s.id === sid)) ||
    (tid && texts.list.find((t) => t.id === tid)) ||
    (iid && images.list.find((i) => i.id === iid)) ||
    (cid && components.list.find((c) => c.id === cid)) ||
    (ref && placedImport(ref))
  if (!rec) return null
  return {
    store: sid
      ? "shape"
      : tid
        ? "text"
        : iid
          ? "image"
          : cid
            ? "component"
            : "import",
    el,
    rec,
  }
}

export function patch(e: Entity, p: Partial<Placed>, save = true) {
  if (e.store === "shape")
    shapes.update(e.rec.id, p as Partial<CanvasShape>, save)
  else if (e.store === "text") texts.update(e.rec.id, p, save)
  else if (e.store === "image") images.update(e.rec.id, p, save)
  else if (e.store === "component") components.update(e.rec.id, p, save)
  else imports.update(e.rec.id, p as Partial<CanvasImport>, save)
}

/**
 * The layers in an auto layout frame's flow, in flow order. Layers that
 * ignore the layout (`abs`) aren't in it.
 */
export function flowKids(frameId: string): Entity[] {
  const find = (store: Entity["store"], attr: string, list: Placed[]) =>
    list
      .filter((r) => r.parent === frameId && !r.abs)
      .flatMap((r) => {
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
  ].sort((a, b) => (a.rec.order ?? 0) - (b.rec.order ?? 0))
}

/** Screen position of the top-left that `rec`'s x / y count from. */
export function originOf(rec: Pick<Placed, "parent" | "item">) {
  const cam = readCamera()
  const host = rec.parent
    ? document.querySelector<HTMLElement>(
        `[data-canvas-shape="${CSS.escape(rec.parent)}"]`
      )
    : rec.item
      ? document.querySelector<HTMLElement>(
          `[data-canvas-item="${CSS.escape(rec.item)}"]`
        )
      : null
  if (!host) return { left: cam.x, top: cam.y, z: cam.z }
  const r = host.getBoundingClientRect()
  // Inside a frame, x / y start inside its border.
  const cs = rec.parent ? getComputedStyle(host) : null
  return {
    left: r.left + (cs ? parseFloat(cs.borderLeftWidth) * cam.z : 0),
    top: r.top + (cs ? parseFloat(cs.borderTopWidth) * cam.z : 0),
    z: cam.z,
  }
}

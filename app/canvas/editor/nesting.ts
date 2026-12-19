// How canvas-made elements render where they belong — inside a frame or
// group, on a card, or loose on the canvas — shared by the shape, text and
// image layers. Also puts saved edits back on placed elements as they mount
// (they mount after the editor restores, and again when they move into or
// out of a frame).

import * as React from "react"

import { editor } from "./editor-store"
import type { Nest } from "./nest"
import { shapes } from "./shapes-store"
import { readCamera } from "./tools-store"

const shapeElement = (id: string) =>
  document.querySelector<HTMLElement>(`[data-canvas-shape="${CSS.escape(id)}"]`)

/** The element a canvas-made element renders into: its frame, card or the canvas. */
export function hostOf(n: Nest & { item: string | null }) {
  if (n.parent) return shapeElement(n.parent)
  if (n.item)
    return document.querySelector(`[data-canvas-item="${CSS.escape(n.item)}"]`)
  return document.querySelector("[data-canvas-world]")
}

/** Off any card and frame: wrapped so the editor can hit it on the canvas. */
export const isLoose = (n: Nest & { item: string | null }) =>
  !n.item && !n.parent

/** True when it sits in an auto layout's flow rather than at its x / y (unless it ignores the layout). */
export const inFlow = (n: Nest) =>
  !!n.parent && !!shapes.get(n.parent)?.auto && !n.abs

/** Position styles: x / y and stacking, or a place in the flow. */
export function placeStyle(
  n: Nest & { x: number; y: number }
): React.CSSProperties {
  const turn = n.rot ? { transform: `rotate(${n.rot}deg)` } : {}
  if (inFlow(n))
    return { position: "relative", order: n.order, zIndex: n.z, ...turn }
  return { left: n.x, top: n.y, zIndex: n.z, ...turn }
}

/** Hidden and locked, as attributes the editor and its CSS read. */
export const stateAttrs = (n: Nest) => ({
  "data-canvas-hidden": n.hidden ? "" : undefined,
  "data-canvas-locked": n.locked ? "" : undefined,
})

const PLACED =
  "[data-canvas-shape], [data-canvas-text], [data-canvas-image], [data-canvas-import], [data-canvas-component]"
const applied = new WeakSet<Element>()

/**
 * For a layer that renders placed elements: re-render once the frames are
 * on the page (an element inside a frame renders into it, and the frame
 * mounts in the same commit), and give every newly mounted element its
 * saved edits — styles and retyped words — which the editor couldn't when
 * it restored before they existed.
 */
export function usePlacedLayer() {
  const v = React.useSyncExternalStore(
    shapes.subscribe,
    shapes.getVersion,
    () => 0
  )
  const [, reread] = React.useReducer((n: number) => n + 1, 0)
  React.useEffect(() => reread(), [v])
  React.useEffect(() => {
    for (const el of document.querySelectorAll(PLACED)) {
      if (applied.has(el)) continue
      applied.add(el)
      editor.reapply(el)
    }
  })
}

const placedById = (id: string) =>
  document.querySelector<HTMLElement>(
    PLACED.split(", ")
      .map((attr) => attr.replace("]", `="${CSS.escape(id)}"]`))
      .join(", ")
  )

/**
 * The placed elements with these ids, once they're on the page — a frame
 * mounts, then what renders into it — rather than guessing a number of
 * frames. Gives up after about a second with whatever has mounted.
 */
export function whenMounted(ids: string[]): Promise<HTMLElement[]> {
  const find = () =>
    ids.flatMap((id) => {
      const el = placedById(id)
      return el ? [el] : []
    })
  return new Promise((resolve) => {
    let frames = 0
    const check = () => {
      const els = find()
      if (els.length === ids.length || ++frames > 60) resolve(els)
      else requestAnimationFrame(check)
    }
    requestAnimationFrame(check)
  })
}

const inside = (r: DOMRect, x: number, y: number) =>
  x >= r.left && x <= r.right && y >= r.top && y <= r.bottom

/** Where a drop lands: its card or frame, and x / y in that container's units. */
export type DropTarget = {
  item: string | null
  parent?: string
  x: number
  y: number
  order?: number
}

/**
 * Where something made at a screen point belongs, as Figma decides it: in
 * the innermost frame under the point (a group isn't a container to draw
 * into), else on the card there, else loose on the canvas — with x / y in
 * that container's units, or a place at the end of its auto layout.
 * `exclude` leaves out what's being dragged: nothing lands in itself.
 */
export function dropTarget(
  clientX: number,
  clientY: number,
  exclude: HTMLElement[] = []
): DropTarget {
  const cam = readCamera()
  // A section goes on the canvas or a card, never into a frame (or a section).
  const sectionDrag = exclude.some((x) => x.hasAttribute("data-section"))
  const frames = [
    ...document.querySelectorAll<HTMLElement>(
      '[data-canvas-shape][data-kind="frame"]'
    ),
  ].filter(
    (el) =>
      !sectionDrag &&
      inside(el.getBoundingClientRect(), clientX, clientY) &&
      !el.closest("[data-canvas-hidden]") &&
      !exclude.some((x) => x === el || x.contains(el))
  )
  // Innermost: the one no other hit frame contains.
  const frame = frames.find(
    (f) => !frames.some((g) => g !== f && f.contains(g))
  )
  if (frame) {
    const id = frame.getAttribute("data-canvas-shape")!
    const rec = shapes.get(id)
    const r = frame.getBoundingClientRect()
    const cs = getComputedStyle(frame)
    const left = r.left + parseFloat(cs.borderLeftWidth) * cam.z
    const top = r.top + parseFloat(cs.borderTopWidth) * cam.z
    const order = rec?.auto
      ? Math.max(
          -1,
          ...[...frame.children].map(
            (c) => Number((c as HTMLElement).style.order) || 0
          )
        ) + 1
      : undefined
    return {
      item: rec?.item ?? null,
      parent: id,
      x: (clientX - left) / cam.z,
      y: (clientY - top) / cam.z,
      ...(order !== undefined ? { order } : {}),
    }
  }
  const card = [...document.querySelectorAll<HTMLElement>("[data-canvas-item]")]
    .reverse()
    .find((el) => inside(el.getBoundingClientRect(), clientX, clientY))
  const r = card?.getBoundingClientRect()
  return {
    item: card?.getAttribute("data-canvas-item") ?? null,
    x: (clientX - (r ? r.left : cam.x)) / cam.z,
    y: (clientY - (r ? r.top : cam.y)) / cam.z,
  }
}

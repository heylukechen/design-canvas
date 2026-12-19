"use client"

// Drag on the empty canvas to select, as in Figma: everything the box
// touches is selected — canvas-made elements at the top of a card or the
// canvas; a frame only once the box holds all of it, and until then the
// layers inside it that the box touches. Shift adds to the selection.

import * as React from "react"

import { editor } from "./editor-store"
import { trackPointer } from "./placed-store"

type Rect = { x: number; y: number; w: number; h: number }

let rect: Rect | null = null
const listeners = new Set<() => void>()
const set = (next: Rect | null) => {
  rect = next
  listeners.forEach((fn) => fn())
}

const PLACED =
  "[data-canvas-shape], [data-canvas-text], [data-canvas-image], [data-canvas-import], [data-canvas-component]"

const touches = (r: DOMRect, m: Rect) =>
  r.left <= m.x + m.w && r.right >= m.x && r.top <= m.y + m.h && r.bottom >= m.y
const holds = (m: Rect, r: DOMRect) =>
  r.left >= m.x && r.right <= m.x + m.w && r.top >= m.y && r.bottom <= m.y + m.h

/** The canvas-made elements directly inside `el` (not inside one another). */
const layersIn = (el: Element) =>
  [...el.querySelectorAll<HTMLElement>(PLACED)].filter(
    (c) => c.parentElement?.closest(PLACED) === el
  )

/** What a selection box picks, outermost first. */
export function marqueeHits(m: Rect): HTMLElement[] {
  const out: HTMLElement[] = []
  const visit = (els: HTMLElement[]) => {
    for (const el of els) {
      if (el.closest("[data-canvas-locked], [data-canvas-hidden]")) continue
      const r = el.getBoundingClientRect()
      if ((!r.width && !r.height) || !touches(r, m)) continue
      const inner = el.getAttribute("data-kind") === "frame" ? layersIn(el) : []
      // A frame with layers is picked whole only when the box holds it.
      if (inner.length && !holds(m, r)) visit(inner)
      else out.push(el)
    }
  }
  visit(
    [...document.querySelectorAll<HTMLElement>(PLACED)].filter(
      (el) => !el.parentElement?.closest(PLACED)
    )
  )
  return out
}

/** Start a selection box at a press on the empty canvas. */
export function startMarquee(press: {
  clientX: number
  clientY: number
  shiftKey: boolean
}) {
  const base = press.shiftKey ? [...editor.live()] : []
  let moved = false
  const box = (ev: PointerEvent): Rect => ({
    x: Math.min(press.clientX, ev.clientX),
    y: Math.min(press.clientY, ev.clientY),
    w: Math.abs(ev.clientX - press.clientX),
    h: Math.abs(ev.clientY - press.clientY),
  })
  trackPointer(
    (ev) => {
      const m = box(ev)
      if (!moved && Math.hypot(m.w, m.h) < 3) return
      moved = true
      set(m)
      const hits = marqueeHits(m)
      editor.setSelection([...base, ...hits.filter((h) => !base.includes(h))])
    },
    () => set(null)
  )
}

/** The selection box while it's being dragged. */
export function Marquee() {
  const m = React.useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => rect,
    () => null
  )
  if (!m) return null
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed z-[46] border border-brand-from bg-brand-from/10"
      style={{ left: m.x, top: m.y, width: m.w, height: m.h }}
    />
  )
}

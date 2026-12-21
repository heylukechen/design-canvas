// Align and distribute, as in Figma: several selected elements line up on
// the selection's own edges or centre; one alone lines up in its frame or
// card. Distribute spaces three or more evenly between the outer two. Only
// canvas-made elements move (a card's own come from code). The maths is
// pure; the rest reads the page and moves through move.ts's movers.

import { editor } from "./editor-store"
import { moversOf, type Mover } from "./move"
import { tidyDeltas } from "./spacing"
import { toBox, union, type Box } from "./snap"

export type Align = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom"

/** How far each box moves to line up with `ref` on one edge or centre. */
export function alignDeltas(boxes: Box[], ref: Box, how: Align) {
  return boxes.map((b) => {
    switch (how) {
      case "left":
        return { dx: ref.l - b.l, dy: 0 }
      case "right":
        return { dx: ref.r - b.r, dy: 0 }
      case "hcenter":
        return { dx: (ref.l + ref.r) / 2 - (b.l + b.r) / 2, dy: 0 }
      case "top":
        return { dx: 0, dy: ref.t - b.t }
      case "bottom":
        return { dx: 0, dy: ref.b - b.b }
      case "vcenter":
        return { dx: 0, dy: (ref.t + ref.b) / 2 - (b.t + b.b) / 2 }
    }
  })
}

/**
 * How far each box moves so the gaps between them are equal along `axis`,
 * with the first and last staying put.
 */
export function distributeDeltas(boxes: Box[], axis: "x" | "y") {
  const start = (b: Box) => (axis === "x" ? b.l : b.t)
  const size = (b: Box) => (axis === "x" ? b.r - b.l : b.b - b.t)
  const order = boxes
    .map((b, i) => ({ b, i }))
    .sort((p, q) => start(p.b) - start(q.b))
  const out = boxes.map(() => ({ dx: 0, dy: 0 }))
  if (order.length < 3) return out
  const first = order[0]!.b
  const last = order[order.length - 1]!.b
  const total = order.reduce((a, o) => a + size(o.b), 0)
  const gap =
    (start(last) + size(last) - start(first) - total) / (order.length - 1)
  let at = start(first)
  for (const o of order) {
    const d = at - start(o.b)
    out[o.i] = axis === "x" ? { dx: d, dy: 0 } : { dx: 0, dy: d }
    at += size(o.b) + gap
  }
  return out
}

const boxOf = (el: Element) => toBox(el.getBoundingClientRect())

/** The frame or card a lone element lines up in, if it's in one. */
function homeOf(m: Mover): Box | null {
  const frame = m.el.parentElement?.closest(
    '[data-canvas-shape][data-kind="frame"]'
  )
  if (frame) return boxOf(frame)
  const card = m.el.closest("[data-canvas-item]")?.lastElementChild
  return card ? boxOf(card) : null
}

/** What the panel can offer for the selection. */
export function alignState() {
  const movers = moversOf(editor.live())
  return {
    align: movers.length > 1 || (movers.length === 1 && !!homeOf(movers[0]!)),
    distribute: movers.length > 2,
    tidy: movers.length > 1,
  }
}

function moveBy(movers: Mover[], deltas: { dx: number; dy: number }[]) {
  // Saved together, so they undo as one step.
  movers.forEach((m, i) =>
    m.set(m.from.x + deltas[i]!.dx, m.from.y + deltas[i]!.dy, true)
  )
}

export function alignSelection(how: Align) {
  const movers = moversOf(editor.live())
  if (!movers.length) return false
  const boxes = movers.map((m) => boxOf(m.el))
  const ref = movers.length > 1 ? union(boxes) : homeOf(movers[0]!)
  if (!ref) return false
  moveBy(movers, alignDeltas(boxes, ref, how))
  return true
}

export function distributeSelection(axis: "x" | "y") {
  const movers = moversOf(editor.live())
  if (movers.length < 3) return false
  moveBy(
    movers,
    distributeDeltas(
      movers.map((m) => boxOf(m.el)),
      axis
    )
  )
  return true
}

/**
 * Tidy up: even out the spacing between two or more layers in a row or a
 * column to the nearest spacing token. The first stays put. One undo step.
 */
export function tidySelection() {
  const movers = moversOf(editor.live())
  if (movers.length < 2) return null
  const tidy = tidyDeltas(movers.map((m) => boxOf(m.el)))
  if (!tidy) return null
  moveBy(movers, tidy.deltas)
  return tidy.gap
}

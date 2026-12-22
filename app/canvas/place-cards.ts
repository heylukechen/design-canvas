// Where cards with no position of their own go: below what's already there,
// in rows, with the cards of one file side by side. A card added to a file
// later goes at the end of its file's row when there's room.

import type { Point } from "./layout-store"

export type Box = Point & { w: number; h: number }
export type Placed = Box & { group?: string }
export type Unplaced = { id: string; group?: string; w: number; h: number }

const GAP = 48
const ROW = 1600

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

export function placeCards(placed: Placed[], cards: Unplaced[]) {
  const out: Record<string, Point> = {}
  const taken = [...placed]
  const rest: Unplaced[] = []
  for (const card of cards) {
    const row = placed.length
      ? taken.filter((p) => card.group && p.group === card.group)
      : []
    const last = row.reduce<Placed | null>(
      (a, b) => (a && a.x + a.w >= b.x + b.w ? a : b),
      null
    )
    const spot = last && {
      x: last.x + last.w + GAP,
      y: last.y,
      w: card.w,
      h: card.h,
    }
    if (!spot || taken.some((t) => overlaps(spot, t))) {
      rest.push(card)
      continue
    }
    out[card.id] = { x: spot.x, y: spot.y }
    taken.push({ ...spot, group: card.group })
  }

  const groups = new Map<string, Unplaced[]>()
  for (const card of rest) {
    const key = card.group ?? card.id
    groups.set(key, [...(groups.get(key) ?? []), card])
  }
  const left = taken.length ? Math.min(...taken.map((t) => t.x)) : 0
  let y = taken.length ? Math.max(...taken.map((t) => t.y + t.h)) + GAP : 0
  let x = left
  let rowH = 0
  for (const group of groups.values()) {
    const w = group.reduce((sum, c) => sum + c.w + GAP, -GAP)
    // A file's cards stay on one row, however long, so states line up.
    if (x > left && x + w > left + ROW) {
      x = left
      y += rowH + GAP
      rowH = 0
    }
    for (const card of group) {
      out[card.id] = { x, y }
      x += card.w + GAP
      rowH = Math.max(rowH, card.h)
    }
  }
  return out
}

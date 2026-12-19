import { describe, expect, it } from "vitest"

import {
  edgeSpacingSnap,
  nearestSpacing,
  spacingSnap,
  tidyDeltas,
} from "./spacing"

const box = (l: number, t: number, w: number, h: number) => ({
  l,
  t,
  r: l + w,
  b: t + h,
})

describe("spacing tokens", () => {
  it("rounds a gap to the nearest token", () => {
    expect(nearestSpacing(0)).toBe(0)
    expect(nearestSpacing(13)).toBe(12)
    expect(nearestSpacing(14.5)).toBe(16)
    expect(nearestSpacing(500)).toBe(64)
  })
})

describe("Tidy up", () => {
  it("evens a row out to the average gap, rounded to a token", () => {
    // gaps 10 and 20 → average 15 → 16
    const boxes = [box(0, 0, 40, 20), box(50, 0, 40, 20), box(110, 0, 40, 20)]
    const t = tidyDeltas(boxes)!
    expect(t.gap).toBe(16)
    expect(t.deltas.map((d) => d.dx)).toEqual([0, 6, 2 + 0])
    // The middle moves from 50 to 56; the last from 110 to 112.
  })
  it("works down a column, and keeps the first one still", () => {
    const boxes = [box(0, 100, 20, 30), box(0, 0, 20, 30), box(0, 50, 20, 30)]
    const t = tidyDeltas(boxes)!
    // Sorted by top: 0, 50, 100 → gaps 20, 20 → 20.
    expect(t.gap).toBe(20)
    expect(t.deltas.map((d) => d.dy)).toEqual([0, 0, 0])
  })
  it("keeps each box's order and moves back-to-front when they overlap", () => {
    const boxes = [box(0, 0, 40, 20), box(30, 0, 40, 20)]
    const t = tidyDeltas(boxes)!
    expect(t.gap).toBe(0)
    expect(t.deltas.map((d) => d.dx)).toEqual([0, 10])
  })
  it("tidies a grid: rows evenly along, and down the page", () => {
    // Two rows of two 40×20 boxes; across gaps 10 and 30 → 20, down 14 → 12 (ties go smaller).
    const boxes = [
      box(0, 0, 40, 20),
      box(50, 0, 40, 20),
      box(0, 34, 40, 20),
      box(70, 34, 40, 20),
    ]
    const t = tidyDeltas(boxes)!
    expect(t.gapX).toBe(20)
    expect(t.gapY).toBe(12)
    expect(t.deltas).toEqual([
      { dx: 0, dy: 0 },
      { dx: 10, dy: 0 },
      { dx: 0, dy: -2 },
      { dx: 60 - 70, dy: -2 },
    ])
  })
  it("lines up near misses but keeps deliberate offsets", () => {
    // Tops 0 and 3 (within a quarter of 20): lined up. Top 12: kept.
    const near = tidyDeltas([box(0, 0, 40, 20), box(60, 3, 40, 20)])!
    expect(near.deltas.map((d) => d.dy)).toEqual([0, -3])
    const kept = tidyDeltas([box(0, 0, 40, 40), box(60, 12, 40, 20)])!
    expect(kept.deltas.map((d) => d.dy)).toEqual([0, 0])
  })
  it("needs two", () => {
    expect(tidyDeltas([box(0, 0, 10, 10)])).toBeNull()
  })
})

describe("smart spacing while moving", () => {
  const a = box(0, 0, 40, 40)
  const c = box(200, 0, 40, 40)
  it("catches the middle between two neighbours", () => {
    // Room between a (ends 40) and c (starts 200) is 160; a 40-wide box
    // centred has gaps of 60. Starting at 97 it needs to go 3 right.
    const moving = box(97, 0, 40, 40)
    const s = spacingSnap(moving, [a, c], 6)
    expect(s.dx).toBe(3)
    expect(s.dy).toBe(0)
    expect(s.guides.map((g) => g.label)).toEqual(["60", "60"])
  })
  it("catches the gap two neighbours already have", () => {
    // a → c gap is 160; a box 160 right of c would repeat it.
    const moving = box(240 + 158, 0, 40, 40)
    const s = spacingSnap(moving, [a, c], 6)
    // Gap to c is 158, wants 160: move 2 right (c ends at 240).
    expect(s.dx).toBe(2)
    expect(s.guides.some((g) => g.label === "160")).toBe(true)
  })
  it("does nothing beyond the tolerance, or on an axis turned off", () => {
    expect(spacingSnap(box(80, 0, 40, 40), [a, c], 6).dx).toBe(0)
    expect(spacingSnap(box(97, 0, 40, 40), [a, c], 6, { x: false }).dx).toBe(0)
  })
  it("ignores neighbours that don't overlap it across the other axis", () => {
    const far = box(0, 500, 40, 40)
    const s = spacingSnap(box(97, 0, 40, 40), [far, c], 6)
    expect(s.dx).toBe(0)
  })
  it("works down the other axis too", () => {
    const top = box(0, 0, 40, 40)
    const bottom = box(0, 200, 40, 40)
    const s = spacingSnap(box(0, 97, 40, 40), [top, bottom], 6)
    expect(s.dy).toBe(3)
    expect(s.guides.every((g) => g.axis === "x")).toBe(true)
  })
})

describe("equal spacing while resizing", () => {
  const a = box(0, 0, 40, 40)
  const b = box(100, 0, 40, 40) // a → b gap is 60
  it("catches the gap two neighbours already have", () => {
    // Dragging the right edge of a box at 200..230 so its left edge… the box
    // being resized starts at 200; its left neighbour is b (ends 140), gap 60.
    // Dragged on its left edge to 196: wants 140 + 60 = 200 → 4 right.
    const moving = box(196, 0, 50, 40)
    const s = edgeSpacingSnap(moving, [a, b], 6, { hx: -1, hy: 0 })
    expect(s.dx).toBe(4)
    expect(s.dy).toBe(0)
    expect(s.guides.some((g) => g.label === "60")).toBe(true)
  })
  it("catches the gap on the side that isn't moving", () => {
    // b | gap 30 | box 170..210, dragging its right edge toward c at 300:
    // wants c.l - 30 = 270 from a right edge at 266 → +4.
    const c = box(300, 0, 40, 40)
    const s = edgeSpacingSnap(box(170, 0, 96, 40), [b, c], 6, { hx: 1, hy: 0 })
    expect(s.dx).toBe(4)
  })
  it("does nothing out of range, on an axis the handle doesn't move, or when off", () => {
    expect(
      edgeSpacingSnap(box(180, 0, 50, 40), [a, b], 6, { hx: -1, hy: 0 }).dx
    ).toBe(0)
    expect(
      edgeSpacingSnap(box(196, 0, 50, 40), [a, b], 6, { hx: 0, hy: 1 }).dx
    ).toBe(0)
    expect(
      edgeSpacingSnap(
        box(196, 0, 50, 40),
        [a, b],
        6,
        { hx: -1, hy: 0 },
        { x: false }
      ).dx
    ).toBe(0)
  })
})

import { describe, expect, it } from "vitest"

import { scaleFields } from "./scale-fields"
import type { CanvasShape } from "./shapes-store"

const frame: CanvasShape = {
  id: "aaaaaaaa",
  kind: "frame",
  item: null,
  x: 10,
  y: 20,
  w: 200,
  h: 100,
  angle: 0,
  auto: { dir: "row", gap: 8, pad: 16, px: 24, align: "center" },
  grid: { cols: 4, gutter: 8, margin: 16 },
  minW: 100,
}

describe("scaling a record (scale-fields.ts)", () => {
  it("scales a frame's size, spacing, grid and limits, keeping the rest", () => {
    const f = scaleFields("shape", frame, 2)
    expect(f.w).toBe(400)
    expect(f.h).toBe(200)
    expect(f.auto).toEqual({
      dir: "row",
      gap: 16,
      pad: 32,
      px: 48,
      align: "center",
    })
    expect(f.grid).toEqual({ cols: 4, gutter: 16, margin: 32 })
    expect(f.minW).toBe(200)
    expect("maxW" in f).toBe(false)
  })
  it("scales a line's length but not its thickness", () => {
    const line = {
      ...frame,
      kind: "line" as const,
      auto: undefined,
      grid: undefined,
    }
    expect(scaleFields("shape", line, 0.5)).toEqual({ w: 100, minW: 50 })
  })
  it("scales a text's fixed width, and leaves one that grows alone", () => {
    const base = { id: "bbbbbbbb", item: null, x: 0, y: 0, text: "Hi" }
    expect(scaleFields("text", { ...base, w: 80 } as never, 1.5)).toEqual({
      w: 120,
    })
    expect(scaleFields("text", base as never, 1.5)).toEqual({})
  })
  it("keeps results inside what the stores accept", () => {
    const f = scaleFields("shape", { ...frame, w: 15_000 } as never, 10)
    expect(f.w).toBe(20_000)
    const tiny = scaleFields("shape", frame, 0.001)
    expect(tiny.w).toBe(1)
    expect((tiny.auto as { gap: number }).gap).toBe(0.01)
    expect((f.grid as { margin: number }).margin).toBeLessThanOrEqual(400)
  })
  it("draws a component or reference bigger instead of resizing it", () => {
    const rec = { id: "cccccccc", item: null, x: 0, y: 0 }
    expect(scaleFields("component", rec, 2)).toEqual({ zoom: 2 })
    expect(scaleFields("import", { ...rec, zoom: 1.5 } as never, 2)).toEqual({
      zoom: 3,
    })
    // A fixed width scales with it; the zoom stays within what's stored.
    expect(scaleFields("component", { ...rec, w: 100 } as never, 2)).toEqual({
      zoom: 2,
      w: 200,
    })
    expect(scaleFields("component", rec, 1000).zoom).toBe(50)
    expect(scaleFields("component", rec, 0.0001).zoom).toBe(0.05)
  })
  it("leaves an image to its own sizing", () => {
    const rec = { id: "cccccccc", item: null, x: 0, y: 0 }
    expect(scaleFields("image", rec, 2)).toEqual({})
  })
})

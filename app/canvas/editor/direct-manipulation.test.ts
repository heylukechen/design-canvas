import { describe, expect, it } from "vitest"

import { alignDeltas, distributeDeltas } from "./align"
import { autoStyle, flowChildStyle, insertIndex } from "./auto-layout"
import { editor } from "./editor-store"
import { readNest } from "./nest"
import { openStep } from "./placed-history"
import {
  angleFrom,
  constrain,
  moveLineEnd,
  normaliseTurn,
  resizeBox,
  resizeTurned,
  scaleInto,
  snapAngle,
} from "./resize"
import { shapes } from "./shapes-store"
import { restackPlan } from "./stack"
import { snapBox, union, type Box } from "./snap"

const box = (l: number, t: number, w: number, h: number): Box => ({
  l,
  t,
  r: l + w,
  b: t + h,
})
const none = { xs: [], ys: [] }

describe("snapping (snap.ts)", () => {
  const target = box(100, 100, 50, 50)

  it("catches the nearest edge within reach, on each axis", () => {
    // Left edge 4 short of the target's right; top 3 past its top.
    const s = snapBox(box(154, 103, 20, 60), [target], none, 6)
    expect(s.dx).toBe(-4)
    expect(s.dy).toBe(-3)
  })
  it("leaves alone what's out of reach", () => {
    const s = snapBox(box(170, 180, 20, 20), [target], none, 6)
    expect(s).toMatchObject({ dx: 0, dy: 0, guides: [] })
  })
  it("catches centres as well as edges", () => {
    // Centre x 127 → the target's centre, 125.
    const s = snapBox(box(117, 300, 20, 20), [target], none, 6)
    expect(s.dx).toBe(-2)
  })
  it("snaps only the edges it's told to (a resize)", () => {
    // The left edge sits on the target's; only the right may move.
    const moving = box(100.5, 300, 47, 20)
    expect(snapBox(moving, [target], none, 6, { x: ["r"], y: [] }).dx).toBe(2.5)
    expect(snapBox(moving, [target], none, 6, { x: [], y: [] }).dx).toBe(0)
  })
  it("catches ruler guides", () => {
    const s = snapBox(box(203, 0, 10, 10), [], { xs: [200], ys: [] }, 6)
    expect(s.dx).toBe(-3)
  })
  it("draws a line through what it caught, spanning both", () => {
    // Top 3 past the target's top; nothing else of it is as near.
    const s = snapBox(box(300, 103, 20, 60), [target], none, 6)
    expect(s.guides).toContainEqual({ axis: "y", at: 100, from: 100, to: 320 })
  })
  it("finds the box around several", () => {
    expect(union([box(0, 0, 10, 10), box(20, 5, 10, 30)])).toEqual({
      l: 0,
      t: 0,
      r: 30,
      b: 35,
    })
  })
})

describe("align and distribute (align.ts)", () => {
  const boxes = [box(0, 0, 10, 10), box(30, 20, 20, 10), box(100, 5, 10, 40)]
  const ref = union(boxes)

  it("lines boxes up on an edge or the centre", () => {
    expect(alignDeltas(boxes, ref, "left").map((d) => d.dx)).toEqual([
      0, -30, -100,
    ])
    expect(alignDeltas(boxes, ref, "right").map((d) => d.dx)).toEqual([
      100, 60, 0,
    ])
    expect(alignDeltas(boxes, ref, "top").map((d) => d.dy)).toEqual([
      0, -20, -5,
    ])
    expect(alignDeltas(boxes, ref, "vcenter").map((d) => d.dy)).toEqual([
      17.5, -2.5, -2.5,
    ])
  })
  it("spaces three or more evenly, keeping the outer two", () => {
    // 110 wide, 40 of boxes: two gaps of 35.
    expect(distributeDeltas(boxes, "x").map((d) => d.dx)).toEqual([0, 15, 0])
    expect(distributeDeltas(boxes.slice(0, 2), "x").map((d) => d.dx)).toEqual([
      0, 0,
    ])
  })
  it("distributes by position, not by the order given", () => {
    const shuffled = [boxes[2], boxes[0], boxes[1]]
    expect(distributeDeltas(shuffled, "x").map((d) => d.dx)).toEqual([0, 0, 15])
  })
})

describe("resizing (resize.ts)", () => {
  const from = { x: 10, y: 20, w: 100, h: 50 }

  it("moves one edge and keeps the opposite one", () => {
    expect(resizeBox(from, { hx: 1, hy: 0 }, { dx: 30, dy: 99 })).toEqual({
      x: 10,
      y: 20,
      w: 130,
      h: 50,
    })
    expect(resizeBox(from, { hx: -1, hy: -1 }, { dx: -20, dy: -10 })).toEqual({
      x: -10,
      y: 10,
      w: 120,
      h: 60,
    })
  })
  it("keeps proportions on a corner with Shift", () => {
    const r = resizeBox(
      from,
      { hx: 1, hy: 1 },
      { dx: 100, dy: 0 },
      { ratio: true }
    )
    expect(r).toMatchObject({ w: 200, h: 100 })
  })
  it("resizes from the centre with ⌥", () => {
    const r = resizeBox(
      from,
      { hx: 1, hy: 0 },
      { dx: 10, dy: 0 },
      { centre: true }
    )
    expect(r).toEqual({ x: 0, y: 20, w: 120, h: 50 })
  })
  it("never collapses", () => {
    const r = resizeBox(from, { hx: 1, hy: 1 }, { dx: -500, dy: -500 })
    expect(r).toMatchObject({ w: 1, h: 1, x: 10, y: 20 })
  })
})

describe("line ends (resize.ts)", () => {
  const line = { x: 0, y: 0, w: 100, angle: 0 }

  it("moves the far end, keeping the start", () => {
    const r = moveLineEnd(line, "end", { dx: 0, dy: 100 })
    expect(r.x).toBe(0)
    expect(r.y).toBe(0)
    expect(r.w).toBeCloseTo(Math.hypot(100, 100))
    expect(r.angle).toBeCloseTo(45)
  })
  it("moves the start, keeping the far end", () => {
    const r = moveLineEnd(line, "start", { dx: 40, dy: 0 })
    expect(r).toMatchObject({ x: 40, y: 0 })
    expect(r.w).toBeCloseTo(60)
    expect(r.angle).toBeCloseTo(0)
  })
  it("keeps to 45° steps with Shift", () => {
    const r = moveLineEnd(line, "end", { dx: 0, dy: 8 }, true)
    expect(r.angle).toBeCloseTo(0)
  })
})

describe("hidden and locked layers (nest.ts)", () => {
  it("reads the flags, and only as booleans", () => {
    expect(readNest({ hidden: true, locked: true })).toEqual({
      hidden: true,
      locked: true,
    })
    expect(readNest({ hidden: false })).toEqual({})
    expect(readNest({ locked: "yes" })).toBe(null)
  })
})

describe("a gesture's undo step (placed-history.ts)", () => {
  const add = () =>
    shapes.add({
      kind: "rect",
      item: null,
      x: 0,
      y: 0,
      w: 10,
      h: 10,
      angle: 0,
    })!

  it("is in place as soon as the gesture ends", async () => {
    const a = add()
    const b = add()
    await new Promise((r) => setTimeout(r, 0))

    // A drag of both, then arrow keys — and ⌘Z straight after.
    const drag = openStep()
    shapes.move(a, 50, 0, true)
    shapes.move(b, 50, 0, true)
    drag()
    const nudge = openStep()
    shapes.move(a, 51, 0, true)
    shapes.move(b, 51, 0, true)
    nudge()

    editor.undo()
    expect([shapes.get(a)?.x, shapes.get(b)?.x]).toEqual([50, 50])
    editor.undo()
    expect([shapes.get(a)?.x, shapes.get(b)?.x]).toEqual([0, 0])
    editor.redo()
    editor.redo()
    expect([shapes.get(a)?.x, shapes.get(b)?.x]).toEqual([51, 51])
  })
})

describe("references nest like other elements (imports-store.ts)", () => {
  it("keeps where a reference sits, and drops a malformed place", async () => {
    const { imports } = await import("./imports-store")
    const { placedImport } = await import("./entities")
    const ref = {
      kind: "figma" as const,
      at: 1,
      url: "https://www.figma.com/design/abc123/Profile-card",
      name: "Profile card",
      nodeId: null,
      x: 10,
      y: 20,
    }
    const id = imports.add(ref)!
    // On the canvas until it says otherwise.
    expect(placedImport(imports.get(id)!)).toMatchObject({ item: null, x: 10 })
    imports.update(id, { parent: "abcd1234", order: 2 }, true)

    const stored = JSON.parse(
      window.localStorage.getItem("design-canvas:imports")!
    )
    expect(stored.list[0]).toMatchObject({ parent: "abcd1234", order: 2 })
    // Read back through the store's checks.
    stored.list.push({ ...stored.list[0], id: "zzzz9999", parent: "<x>" })
    window.localStorage.setItem(
      "design-canvas:imports",
      JSON.stringify(stored)
    )
    const { loadImports } = await import("./imports-store")
    const back = loadImports()
    expect(back).toHaveLength(1)
    expect(back[0]).toMatchObject({ parent: "abcd1234", order: 2 })
    imports.remove(id)
  })
})

describe("scaling a selection (scaleInto)", () => {
  const from = { x: 100, y: 100, w: 200, h: 100 }

  it("keeps each element's place in the box, in proportion", () => {
    // The box doubles in width and halves in height, from the same corner.
    const to = { x: 100, y: 100, w: 400, h: 50 }
    expect(scaleInto(from, to, { x: 150, y: 120, w: 50, h: 40 })).toEqual({
      x: 200,
      y: 110,
      w: 100,
      h: 20,
    })
  })
  it("moves with the box when it only moves", () => {
    const to = { ...from, x: 130, y: 90 }
    expect(scaleInto(from, to, { x: 100, y: 100, w: 20, h: 20 })).toEqual({
      x: 130,
      y: 90,
      w: 20,
      h: 20,
    })
  })
  it("leaves the size alone when the box has none to scale from", () => {
    const flat = { x: 0, y: 0, w: 0, h: 0 }
    const to = { x: 5, y: 5, w: 40, h: 40 }
    expect(scaleInto(flat, to, { x: 0, y: 0, w: 10, h: 10 })).toEqual({
      x: 5,
      y: 5,
      w: 10,
      h: 10,
    })
  })
})

describe("reordering layers (restackPlan)", () => {
  const ids = ["a", "b", "c", "d"]

  it("puts a layer just above another", () => {
    expect(restackPlan(ids, ["d"], "b")).toEqual(["a", "d", "b", "c"])
  })
  it("moves to the bottom when nothing is below", () => {
    expect(restackPlan(ids, ["a"], null)).toEqual(["b", "c", "d", "a"])
  })
  it("moves several together, in the order given", () => {
    expect(restackPlan(ids, ["c", "a"], "d")).toEqual(["b", "c", "a", "d"])
  })
  it("takes layers from another container into the list", () => {
    expect(restackPlan(ids, ["x"], "a")).toEqual(["x", "a", "b", "c", "d"])
  })
  it("goes to the bottom when the target isn't there", () => {
    expect(restackPlan(ids, ["a"], "gone")).toEqual(["b", "c", "d", "a"])
  })
})

describe("constraints (constrain)", () => {
  const child = { x: 20, y: 10, w: 40, h: 30 }
  const from = { w: 200, h: 100 }
  const to = { w: 300, h: 160 }

  it("leaves a layer alone by default (left / top)", () => {
    expect(constrain(child, from, to)).toEqual(child)
  })
  it("keeps its distance from the right and bottom edges", () => {
    expect(constrain(child, from, to, { h: "right", v: "bottom" })).toEqual({
      x: 120,
      y: 70,
      w: 40,
      h: 30,
    })
  })
  it("stretches when pinned to both sides", () => {
    expect(constrain(child, from, to, { h: "both", v: "both" })).toEqual({
      x: 20,
      y: 10,
      w: 140,
      h: 90,
    })
  })
  it("stays centred", () => {
    expect(constrain(child, from, to, { h: "center", v: "center" })).toEqual({
      x: 70,
      y: 40,
      w: 40,
      h: 30,
    })
  })
  it("scales in proportion", () => {
    expect(constrain(child, from, to, { h: "scale", v: "scale" })).toEqual({
      x: 30,
      y: 16,
      w: 60,
      h: 48,
    })
  })
  it("never goes below one px", () => {
    expect(constrain(child, from, { w: 10, h: 10 }, { h: "both" }).w).toBe(1)
  })
})

describe("auto layout styles (auto-layout.ts)", () => {
  const base = { dir: "row" as const, gap: 8, pad: 12 }

  it("hugs by default, with padding all round", () => {
    const s = autoStyle(base, 300, 200)
    expect(s).toMatchObject({
      display: "flex",
      flexDirection: "row",
      gap: 8,
      paddingLeft: 12,
      paddingTop: 12,
      alignItems: "flex-start",
      justifyContent: "flex-start",
      flexWrap: "nowrap",
    })
    expect(s.width).toBeUndefined()
    expect(s.height).toBeUndefined()
  })
  it("takes padding per axis, alignment, wrap and fixed sides", () => {
    const s = autoStyle(
      {
        ...base,
        px: 20,
        py: 4,
        align: "center",
        justify: "between",
        wrap: true,
        sizeW: "fixed",
      },
      300,
      200
    )
    expect(s).toMatchObject({
      paddingLeft: 20,
      paddingRight: 20,
      paddingTop: 4,
      paddingBottom: 4,
      alignItems: "center",
      justifyContent: "space-between",
      flexWrap: "wrap",
      width: 300,
    })
    expect(s.height).toBeUndefined()
  })
  it("fills along the direction by sharing the room, across by stretching", () => {
    const row = flowChildStyle({ fillX: true, fillY: true }, "row")
    expect(row.style).toMatchObject({ flex: "1 1 0", alignSelf: "stretch" })
    expect(row.fillW && row.fillH).toBe(true)
    const col = flowChildStyle({ fillX: true }, "column")
    expect(col.style).toEqual({ alignSelf: "stretch" })
    expect(col.fillH).toBe(false)
  })
  it("places a dropped layer past the middles the pointer has passed", () => {
    expect(insertIndex([10, 50, 90], 5)).toBe(0)
    expect(insertIndex([10, 50, 90], 60)).toBe(2)
    expect(insertIndex([10, 50, 90], 500)).toBe(3)
    expect(insertIndex([], 5)).toBe(0)
  })
})

describe("resizing a turned box (resizeTurned)", () => {
  const box = { x: 100, y: 100, w: 200, h: 100 }
  const centre = (b: typeof box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })
  const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 6)

  it("is resizeBox when it isn't turned", () => {
    const h = { hx: 1, hy: 1 } as const
    const d = { dx: 30, dy: 12 }
    expect(resizeTurned(box, h, d, 0)).toEqual(resizeBox(box, h, d))
    const l = { hx: -1, hy: 0 } as const
    expect(resizeTurned(box, l, d, 0)).toEqual(resizeBox(box, l, d))
  })
  it("grows along its own axis, the far edge staying put on screen", () => {
    // Turned 90°: its right handle now points down the screen.
    const next = resizeTurned(box, { hx: 1, hy: 0 }, { dx: 0, dy: 40 }, 90)
    expect(next.w).toBe(240)
    expect(next.h).toBe(100)
    // The left edge's midpoint, turned 90° about the centre, was at
    // (cx, cy - w/2) and still is.
    const mid = (b: typeof box) => ({
      x: centre(b).x,
      y: centre(b).y - b.w / 2,
    })
    near(mid(next).x, mid(box).x)
    near(mid(next).y, mid(box).y)
  })
  it("keeps the opposite corner fixed at 45°", () => {
    const rot = 45
    const corner = (b: typeof box, sx: number, sy: number) => {
      const a = (rot * Math.PI) / 180
      const [lx, sy2] = [(sx * b.w) / 2, (sy * b.h) / 2]
      const c = centre(b)
      return {
        x: c.x + lx * Math.cos(a) - sy2 * Math.sin(a),
        y: c.y + lx * Math.sin(a) + sy2 * Math.cos(a),
      }
    }
    const next = resizeTurned(box, { hx: 1, hy: 1 }, { dx: 25, dy: 10 }, rot)
    const [before, after] = [corner(box, -1, -1), corner(next, -1, -1)]
    near(after.x, before.x)
    near(after.y, before.y)
  })
  it("keeps proportions with ratio, turned", () => {
    const next = resizeTurned(box, { hx: 1, hy: 1 }, { dx: 40, dy: 5 }, 30, {
      ratio: true,
    })
    near(next.w / next.h, box.w / box.h)
  })
})

describe("turning by a handle", () => {
  it("measures the angle of a point around a centre", () => {
    expect(angleFrom({ x: 0, y: 0 }, { x: 10, y: 0 })).toBe(0)
    expect(angleFrom({ x: 0, y: 0 }, { x: 0, y: 10 })).toBe(90)
    expect(angleFrom({ x: 5, y: 5 }, { x: 5, y: -5 })).toBe(-90)
  })
  it("snaps to steps and keeps a turn in range", () => {
    expect(snapAngle(31, 15)).toBe(30)
    expect(snapAngle(38, 15)).toBe(45)
    expect(normaliseTurn(190)).toBe(-170)
    expect(normaliseTurn(-190)).toBe(170)
    expect(normaliseTurn(360)).toBe(0)
    expect(normaliseTurn(180)).toBe(180)
  })
})

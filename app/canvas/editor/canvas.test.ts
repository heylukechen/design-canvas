import { compileSchema, encodeBinarySchema, parseSchema } from "kiwi-schema"
import { deflateSync } from "fflate"
import { beforeEach, describe, expect, it, vi } from "vitest"

import {
  changeName,
  customId,
  optionLabel,
  validCustom,
  CONTROLS,
} from "./controls"
import { editor } from "./editor-store"
import { loadEdits } from "./edits-storage"
import { decodeFigmaClipboard, pathFromCommands } from "./figma-paste"
import { parseFigmaUrl } from "./imports-store"
import { isId, isNum, readItem, readNest } from "./nest"
import { PlacedStore } from "./placed-store"
import { shapes } from "./shapes-store"
import { splitTip } from "./tooltips"

beforeEach(() => window.localStorage.clear())

describe("stored-record checks (nest.ts)", () => {
  it("accepts ids made by newId and nothing else", () => {
    expect(isId("a1b2c3d4")).toBe(true)
    expect(isId("A1B2")).toBe(false)
    expect(isId("abc")).toBe(false)
    expect(isId('x"]; alert(1)')).toBe(false)
  })
  it("checks a layer's zoom", () => {
    expect(readNest({ zoom: 2 })).toEqual({ zoom: 2 })
    expect(readNest({ zoom: 1 })).toEqual({})
    expect(readNest({ zoom: 0 })).toBeNull()
    expect(readNest({ zoom: 51 })).toBeNull()
    expect(readNest({ zoom: "2" })).toBeNull()
  })
  it("bounds numbers", () => {
    expect(isNum(10)).toBe(true)
    expect(isNum(Number.NaN)).toBe(false)
    expect(isNum(5_000_000)).toBe(false)
    expect(isNum("4")).toBe(false)
  })
  it("reads a card id, the canvas, or rejects", () => {
    expect(readItem("example-card")).toBe("example-card")
    expect(readItem(null)).toBe(null)
    expect(readItem(42)).toBe(undefined)
  })
  it("reads parent, order and z", () => {
    expect(readNest({ parent: "abcd1234", order: 2, z: 3 })).toEqual({
      parent: "abcd1234",
      order: 2,
      z: 3,
    })
    expect(readNest({})).toEqual({})
    expect(readNest({ parent: "<script>" })).toBe(null)
  })
})

describe("Figma links", () => {
  it("names a frame from its link", () => {
    const f = parseFigmaUrl(
      "https://www.figma.com/design/abc123XYZ/Example-Frame?node-id=12-34"
    )
    expect(f).toMatchObject({
      name: "Example Frame",
      nodeId: "12-34",
    })
  })
  it("ignores anything that isn't a figma.com design link", () => {
    expect(parseFigmaUrl("https://example.com/design/abc")).toBe(null)
    expect(parseFigmaUrl("javascript:alert(1)")).toBe(null)
  })
})

describe("vector paths (pathFromCommands)", () => {
  const commands = (...parts: [number, ...number[]][]) => {
    const size = parts.reduce((n, [, ...v]) => n + 1 + v.length * 4, 0)
    const b = new Uint8Array(size)
    const view = new DataView(b.buffer)
    let o = 0
    for (const [cmd, ...v] of parts) {
      b[o++] = cmd
      for (const x of v) {
        view.setFloat32(o, x, true)
        o += 4
      }
    }
    return b
  }
  it("turns commands into SVG path data", () => {
    expect(
      pathFromCommands(commands([1, 0, 0], [2, 16, 0], [2, 8, 14], [0]))
    ).toBe("M0 0 L16 0 L8 14 Z")
    expect(pathFromCommands(commands([1, 0, 0], [4, 1, 2, 3, 4, 5, 6]))).toBe(
      "M0 0 C1 2 3 4 5 6"
    )
  })
  it("refuses what it can't fully account for", () => {
    const ok = commands([1, 0, 0], [2, 16, 0])
    expect(pathFromCommands(ok.subarray(0, ok.length - 1))).toBe(null)
    expect(pathFromCommands(commands([9, 0, 0]))).toBe(null)
    expect(pathFromCommands(commands([2, 0, 0]))).toBe(null) // must start with a move
  })
})

describe("Figma clipboard decoding", () => {
  it("reads the layers out of a fig-kiwi clipboard", () => {
    const schema = parseSchema(`
      enum NodeType { DOCUMENT = 0; CANVAS = 1; FRAME = 2; TEXT = 3; }
      struct GUID { uint sessionID; uint localID; }
      message ParentIndex { GUID guid = 1; string position = 2; }
      message TextData { string characters = 1; }
      message NodeChange { GUID guid = 1; ParentIndex parentIndex = 2; NodeType type = 3; string name = 4; TextData textData = 5; }
      message Message { NodeChange[] nodeChanges = 1; }
    `)
    const message = compileSchema(schema).encodeMessage({
      nodeChanges: [
        { guid: { sessionID: 1, localID: 1 }, type: "CANVAS", name: "Page" },
        {
          guid: { sessionID: 1, localID: 2 },
          parentIndex: { guid: { sessionID: 1, localID: 1 }, position: "!" },
          type: "TEXT",
          name: "Title",
          textData: { characters: "Hello" },
        },
      ],
    })
    const parts = [
      deflateSync(encodeBinarySchema(schema)),
      deflateSync(message),
    ]
    const archive = new Uint8Array(
      12 + parts.reduce((n, p) => n + 4 + p.length, 0)
    )
    const view = new DataView(archive.buffer)
    archive.set(new TextEncoder().encode("fig-kiwi"))
    view.setUint32(8, 20, true)
    let o = 12
    for (const p of parts) {
      view.setUint32(o, p.length, true)
      archive.set(p, o + 4)
      o += 4 + p.length
    }
    const b64 = (s: string | Uint8Array) =>
      Buffer.from(typeof s === "string" ? s : s).toString("base64")
    const html = `<span data-metadata="<!--(figmeta)${b64('{"fileKey":"Key123"}')}(/figmeta)-->"></span><span data-buffer="<!--(figma)${b64(archive)}(/figma)-->"></span>`
    const decoded = decodeFigmaClipboard(html)
    expect(decoded?.fileKey).toBe("Key123")
    expect(decoded?.nodes.map((n) => n.name)).toEqual(["Page", "Title"])
  })
  it("says null for a clipboard without Figma data", () => {
    expect(decodeFigmaClipboard("<p>hi</p>")).toBe(null)
  })
})

describe("custom values (controls.ts)", () => {
  it("checks a value for its kind", () => {
    expect(validCustom("color", "#e4572e")).toBe(true)
    expect(validCustom("color", "red")).toBe(false)
    expect(validCustom("length", "12")).toBe(true)
    expect(validCustom("length", "-1")).toBe(false)
    expect(validCustom("type", "16/600")).toBe(true)
    expect(validCustom("type", "16/650")).toBe(false)
  })
  it("labels and applies a custom pick", () => {
    const fill = CONTROLS.find((c) => c.control === "fill")!
    expect(optionLabel(fill, customId("#123456"))).toBe("custom · #123456")
    expect(fill.css(customId("#123456"))).toEqual({
      "background-color": "#123456",
    })
    const gap = CONTROLS.find((c) => c.control === "gap")!
    expect(gap.css(customId("10"))).toEqual({ gap: "10px" })
  })
})

describe("PlacedStore", () => {
  type Rec = { id: string; x: number; y: number; note?: string }
  const read = (v: unknown) => {
    const r = v as Rec
    return r && isId(r.id) && isNum(r.x) && isNum(r.y) ? r : null
  }
  const make = () =>
    new PlacedStore<Rec>({
      key: "test:recs",
      version: 1,
      max: 2,
      read,
      noun: "recs",
    })

  it("adds, saves and loads back", () => {
    const a = make()
    const id = a.add({ x: 1, y: 2 })!
    a.move(id, 5, 6, true)
    expect(make().get(id)).toMatchObject({ x: 5, y: 6 })
  })
  it("refuses past its limit instead of dropping anything", () => {
    const s = make()
    expect(s.add({ x: 0, y: 0 })).not.toBe(null)
    expect(s.add({ x: 0, y: 0 })).not.toBe(null)
    expect(s.add({ x: 0, y: 0 })).toBe(null)
    expect(s.list).toHaveLength(2)
  })
  it("unsets fields patched to undefined", () => {
    const s = make()
    const id = s.add({ x: 0, y: 0, note: "hi" })!
    s.update(id, { note: undefined })
    expect("note" in s.get(id)!).toBe(false)
  })
  it("drops stored records its reader rejects", () => {
    window.localStorage.setItem(
      "test:recs",
      JSON.stringify({
        v: 1,
        list: [
          { id: "abcd1234", x: 1, y: 1 },
          { id: "BAD", x: 1, y: 1 },
        ],
      })
    )
    expect(make().list.map((r) => r.id)).toEqual(["abcd1234"])
  })
})

describe("shapes", () => {
  it("names shapes as Figma does, and keeps the name", () => {
    const a = shapes.add({
      kind: "rect",
      item: null,
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      angle: 0,
    })!
    const b = shapes.add({
      kind: "rect",
      item: null,
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      angle: 0,
    })!
    expect(shapes.get(b)?.name).toBe("Rectangle 2")
    shapes.remove(a)
    expect(shapes.get(b)?.name).toBe("Rectangle 2")
  })
  it("removes what's inside a frame with it", () => {
    const f = shapes.add({
      kind: "frame",
      item: null,
      x: 0,
      y: 0,
      w: 9,
      h: 9,
      angle: 0,
    })!
    const c = shapes.add({
      kind: "rect",
      item: null,
      parent: f,
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      angle: 0,
    })!
    shapes.remove(f)
    expect(shapes.get(c)).toBe(undefined)
  })
})

describe("undo for placed elements (placed-history.ts)", () => {
  it("undoes and redoes a change as one step", async () => {
    await import("./placed-history")
    const before = shapes.list.length
    const id = shapes.add({
      kind: "ellipse",
      item: null,
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      angle: 0,
    })!
    shapes.move(id, 40, 0, true)
    // The step closes a task later.
    await new Promise((r) => setTimeout(r, 0))
    editor.undo()
    expect(shapes.list).toHaveLength(before)
    editor.redo()
    expect(shapes.get(id)).toMatchObject({ x: 40 })
  })
})

describe("saved style edits (edits-storage.ts)", () => {
  const record = (control: string, props: Record<string, string>) => ({
    src: "canvas-text/ab12cd34.tsx:1:1",
    control,
    label: control,
    tag: "div",
    item: "none",
    props,
    from: "a",
    to: "b",
  })
  const save = (records: unknown[]) =>
    window.localStorage.setItem(
      "edits:test",
      JSON.stringify({ v: 1, records, stale: [] })
    )

  it("keeps a text-align edit", () => {
    save([record("text-align", { "text-align": "center" })])
    expect(loadEdits("edits:test").records).toHaveLength(1)
  })
  it("drops one with a value it doesn't know", () => {
    save([record("text-align", { "text-align": "justify; color: red" })])
    expect(loadEdits("edits:test").records).toHaveLength(0)
  })
  it("keeps the JSX tag a record names, and drops one that isn't a tag", () => {
    const edit = record("text-align", { "text-align": "center" })
    save([
      { ...edit, layer: "Card.Header" },
      { ...edit, control: "opacity", layer: '"><script>' },
    ])
    const [named, odd] = loadEdits("edits:test").records
    expect(named?.layer).toBe("Card.Header")
    expect(odd).toBeDefined()
    expect(odd?.layer).toBeUndefined()
  })
})

describe("turning, constraints, clipping and grids (readers)", () => {
  it("reads a rotation and constraints, and rejects bad ones", () => {
    expect(readNest({ rot: 45, pin: { h: "right", v: "both" } })).toEqual({
      rot: 45,
      pin: { h: "right", v: "both" },
    })
    expect(readNest({ rot: 4000 })).toBe(null)
    expect(readNest({ pin: { h: "diagonal" } })).toBe(null)
    expect(readNest({ pin: "left" })).toBe(null)
  })

  const frame = (extra: Record<string, unknown>) => ({
    id: "ab12cd34",
    kind: "frame",
    item: null,
    x: 0,
    y: 0,
    w: 300,
    h: 200,
    angle: 0,
    ...extra,
  })
  const load = async (list: unknown[]) => {
    window.localStorage.setItem(
      "design-canvas:shapes",
      JSON.stringify({ v: 1, list })
    )
    vi.resetModules()
    return (await import("./shapes-store")).shapes.list
  }

  it("keeps a frame's clip and grid", async () => {
    const [f] = await load([
      frame({ clip: true, grid: { cols: 12, gutter: 16, margin: 16 } }),
    ])
    expect(f!.clip).toBe(true)
    expect(f!.grid).toEqual({ cols: 12, gutter: 16, margin: 16 })
  })
  it("drops a frame whose grid is out of range", async () => {
    const list = await load([
      frame({ grid: { cols: 99, gutter: 16, margin: 16 } }),
      frame({ id: "ef56ab78", grid: { cols: 3, gutter: -1, margin: 0 } }),
      frame({ id: "cd34ef56", clip: "yes" }),
    ])
    expect(list).toHaveLength(0)
  })
})

describe("auto layout settings (readers)", () => {
  const frame = (auto: unknown) => ({
    id: "ab12cd34",
    kind: "frame",
    item: null,
    x: 0,
    y: 0,
    w: 300,
    h: 200,
    angle: 0,
    auto,
  })
  const load = async (list: unknown[]) => {
    window.localStorage.setItem(
      "design-canvas:shapes",
      JSON.stringify({ v: 1, list })
    )
    vi.resetModules()
    return (await import("./shapes-store")).shapes.list
  }

  it("still reads a frame saved with only direction, gap and padding", async () => {
    const [f] = await load([frame({ dir: "row", gap: 8, pad: 0 })])
    expect(f!.auto).toEqual({ dir: "row", gap: 8, pad: 0 })
  })
  it("reads the new settings", async () => {
    const full = {
      dir: "column",
      gap: 4,
      pad: 8,
      px: 16,
      py: 2,
      align: "stretch",
      justify: "between",
      wrap: true,
      sizeW: "fixed",
      sizeH: "hug",
    }
    const [f] = await load([frame(full)])
    expect(f!.auto).toEqual(full)
  })
  it("drops a frame with a setting it doesn't know", async () => {
    const list = await load([
      frame({ dir: "row", gap: 8, pad: 0, align: "diagonal" }),
      {
        ...frame({ dir: "row", gap: 8, pad: 0, sizeW: "huge" }),
        id: "ef56ab78",
      },
      { ...frame({ dir: "row", gap: 8, pad: 0, px: -3 }), id: "cd34ef56" },
    ])
    expect(list).toHaveLength(0)
  })
  it("reads fill and ignore flags on any layer", () => {
    expect(readNest({ fillX: true, abs: true })).toEqual({
      fillX: true,
      abs: true,
    })
    expect(readNest({ fillY: "yes" })).toBe(null)
  })
})

describe("line height, letter spacing and per-side edits", () => {
  const save = (records: unknown[]) =>
    window.localStorage.setItem(
      "edits:test2",
      JSON.stringify({ v: 1, records, stale: [] })
    )
  const rec = (control: string, props: Record<string, string>) => ({
    src: "canvas-text/ab12cd34.tsx:1:1",
    control,
    label: control,
    tag: "div",
    item: "none",
    props,
    from: "a",
    to: "b",
  })
  const control = (name: string) => CONTROLS.find((c) => c.control === name)!

  it("sets line height and letter spacing from the type tokens' values", () => {
    expect(control("line-height").css("1.5")).toEqual({ "line-height": "1.5" })
    expect(control("letter-spacing").css("-0.02em")).toEqual({
      "letter-spacing": "-0.02em",
    })
    expect(control("letter-spacing").css("0")).toEqual({
      "letter-spacing": "normal",
    })
    const lines = control("line-height").groups[0]!.items.map((o) => o.id)
    expect(lines).toContain("1.15")
    expect(lines).toContain("24px")
  })
  it("keeps saved line height, spacing, corner and side edits", () => {
    save([
      rec("line-height", { "line-height": "1.4" }),
      rec("letter-spacing", { "letter-spacing": "0.01em" }),
      rec("radius-tl", { "border-top-left-radius": "8px" }),
      rec("stroke-top", { "border-top-width": "2px", "border-style": "solid" }),
      rec("padding-left", { "padding-left": "16px" }),
    ])
    expect(loadEdits("edits:test2").records).toHaveLength(5)
  })
  it("names each side's change for the Changes list", () => {
    expect(changeName(control("padding-top"))).toBe("Padding top")
    expect(changeName(control("radius-bl"))).toBe("Radius bottom left")
    expect(changeName(control("stroke-right"))).toBe("Stroke right")
  })
  it("knows which controls are sides of which", () => {
    expect(control("padding-top").of).toBe("padding-y")
    expect(control("padding-x").sides).toEqual([
      "padding-left",
      "padding-right",
    ])
    expect(control("text-style").overrides).toContain("line-height")
  })
  it("reads and styles padding per side on an auto layout frame", async () => {
    window.localStorage.setItem(
      "design-canvas:shapes",
      JSON.stringify({
        v: 1,
        list: [
          {
            id: "ab12cd34",
            kind: "frame",
            item: null,
            x: 0,
            y: 0,
            w: 100,
            h: 100,
            angle: 0,
            auto: { dir: "row", gap: 4, pad: 8, pt: 1, pr: 2, pb: 3, pl: 4 },
          },
          {
            id: "ef56ab78",
            kind: "frame",
            item: null,
            x: 0,
            y: 0,
            w: 100,
            h: 100,
            angle: 0,
            auto: { dir: "row", gap: 4, pad: 8, pl: -2 },
          },
        ],
      })
    )
    vi.resetModules()
    const { shapes } = await import("./shapes-store")
    const { autoStyle } = await import("./auto-layout")
    expect(shapes.list).toHaveLength(1)
    expect(autoStyle(shapes.list[0]!.auto!, 100, 100)).toMatchObject({
      paddingTop: 1,
      paddingRight: 2,
      paddingBottom: 3,
      paddingLeft: 4,
    })
  })
})

describe("min and max sizes (readNest)", () => {
  it("reads limits that are positive and bounded", () => {
    expect(readNest({ minW: 300, maxH: 120 })).toEqual({ minW: 300, maxH: 120 })
  })
  it("rejects zero, negative, huge or non-numeric limits", () => {
    expect(readNest({ minW: 0 })).toBe(null)
    expect(readNest({ maxW: -4 })).toBe(null)
    expect(readNest({ maxH: 50_000 })).toBe(null)
    expect(readNest({ minH: "10" })).toBe(null)
  })
})

describe("a picture as a shape's fill (shapes-store.ts)", () => {
  const shape = (extra: Record<string, unknown>) => ({
    id: "ab12cd34",
    kind: "rect",
    item: null,
    x: 0,
    y: 0,
    w: 100,
    h: 100,
    angle: 0,
    ...extra,
  })
  const load = async (list: unknown[]) => {
    window.localStorage.setItem(
      "design-canvas:shapes",
      JSON.stringify({ v: 1, list })
    )
    vi.resetModules()
    const mod = await import("./shapes-store")
    return mod
  }

  it("keeps a fill image and lists its file once", async () => {
    const fill = { file: "fill0001", name: "photo.jpg", fit: "cover" }
    const { shapes, fillImages } = await load([
      shape({ fillImage: fill }),
      shape({ id: "ef56ab78", fillImage: fill }),
    ])
    expect(shapes.list[0]!.fillImage).toEqual(fill)
    expect(fillImages()).toEqual([fill])
  })
  it("drops a shape whose fill image is malformed", async () => {
    const { shapes } = await load([
      shape({ fillImage: { file: "x", name: "a", fit: "cover" } }),
      shape({
        id: "ef56ab78",
        fillImage: { file: "fill0001", name: "a", fit: "stretch" },
      }),
      shape({ id: "cd34ef56", fillImage: "photo.jpg" }),
    ])
    expect(shapes.list).toHaveLength(0)
  })
})

describe("several lines and lists in a canvas text", () => {
  it("keeps line breaks and tidies the spaces", async () => {
    const { tidyLines } = await import("./text-edit")
    expect(tidyLines("one  two\n  three \n\nfour")).toBe(
      "one two\nthree\n\nfour"
    )
    expect(tidyLines("\n\nhello\n")).toBe("hello")
    expect(tidyLines("a\r\nb")).toBe("a\nb")
  })
  it("passes line breaks through a saved text edit", () => {
    window.localStorage.setItem(
      "edits:test3",
      JSON.stringify({
        v: 1,
        records: [
          {
            src: "canvas-text/ab12cd34.tsx:1:1",
            control: "text-0",
            label: "Text",
            tag: "div",
            item: "none",
            props: {},
            from: "Text",
            to: "one\ntwo\nthree",
            text: "one\ntwo\nthree",
            index: 0,
          },
        ],
        stale: [],
      })
    )
    expect(loadEdits("edits:test3").records[0]!.text).toBe("one\ntwo\nthree")
  })
  it("reads a text's list kind and rejects others", async () => {
    const text = (extra: Record<string, unknown>) => ({
      id: "ab12cd34",
      item: null,
      x: 0,
      y: 0,
      text: "one\ntwo",
      ...extra,
    })
    window.localStorage.setItem(
      "design-canvas:texts",
      JSON.stringify({
        v: 1,
        list: [
          text({ list: "number" }),
          text({ id: "ef56ab78", list: "roman" }),
          text({ id: "cd34ef56" }),
        ],
      })
    )
    vi.resetModules()
    const { texts } = await import("./texts-store")
    expect(texts.list.map((t) => t.list)).toEqual(["number", undefined])
  })
})

describe("tooltips", () => {
  it("sets a title's shortcut apart from its words", () => {
    expect(splitTip("Undo (⌘Z)")).toEqual({ text: "Undo", keys: "⌘Z" })
    expect(splitTip("Hand (H)")).toEqual({ text: "Hand", keys: "H" })
    expect(splitTip("Width (empty for auto)")).toEqual({
      text: "Width (empty for auto)",
      keys: "",
    })
  })
})

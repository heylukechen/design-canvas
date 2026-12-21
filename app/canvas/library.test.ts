import { beforeEach, describe, expect, it, vi } from "vitest"

import {
  LIBRARY,
  libraryEntry,
  swapProps,
  valueOf,
  withDefaults,
} from "./library"
import { readProps } from "./editor/components-store"

beforeEach(() => window.localStorage.clear())

describe("the component library (library.tsx)", () => {
  it("has a unique id and a capitalised name for every entry", () => {
    const ids = LIBRARY.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const e of LIBRARY) {
      expect(e.id).toMatch(/^[a-z0-9-]{1,40}$/)
      expect(e.name.charAt(0)).toBe(e.name.charAt(0).toUpperCase())
    }
  })
  it("gives every prop a default of its own type, and enums one of their options", () => {
    for (const e of LIBRARY)
      for (const d of e.props) {
        if (d.type === "boolean") expect(typeof d.default).toBe("boolean")
        else expect(typeof d.default).toBe("string")
        if (d.type === "enum") expect(d.options).toContain(d.default)
        expect(d.name).toMatch(/^[a-zA-Z]{1,30}$/)
      }
  })
  it("writes JSX for every entry from its defaults", () => {
    for (const e of LIBRARY) {
      const jsx = e.jsx(withDefaults(e, {}))
      expect(jsx.startsWith("<")).toBe(true)
      expect(jsx).not.toContain("undefined")
    }
  })
  it("leaves default props out of the JSX and writes the rest", () => {
    const button = libraryEntry("button")!
    expect(button.jsx(withDefaults(button, {}))).toBe("<Button>Button</Button>")
    expect(
      button.jsx(
        withDefaults(button, {
          variant: "secondary",
          size: "sm",
          label: "Save",
        })
      )
    ).toBe('<Button variant="secondary" size="sm">Save</Button>')
    expect(button.jsx(withDefaults(button, { disabled: true }))).toBe(
      "<Button disabled>Button</Button>"
    )
  })
  it("ignores a stored prop of the wrong type", () => {
    const button = libraryEntry("button")!
    const def = button.props.find((p) => p.name === "disabled")!
    expect(valueOf(def, { disabled: "yes" })).toBe(false)
  })
})

describe("placed components (components-store.ts)", () => {
  it("reads props of short strings and booleans", () => {
    expect(readProps({ label: "Save", disabled: true })).toEqual({
      label: "Save",
      disabled: true,
    })
    expect(readProps({ label: 3 })).toBe(null)
    expect(readProps({ "bad name": "x" })).toBe(null)
    expect(readProps({ label: "x".repeat(301) })).toBe(null)
    expect(readProps(["a"])).toBe(null)
  })

  const rec = (extra: Record<string, unknown>) => ({
    id: "ab12cd34",
    item: null,
    x: 0,
    y: 0,
    kind: "button",
    props: {},
    ...extra,
  })
  const load = async (list: unknown[]) => {
    window.localStorage.setItem(
      "design-canvas:components",
      JSON.stringify({ v: 1, list })
    )
    vi.resetModules()
    return (await import("./editor/components-store")).components.list
  }

  it("keeps a component of a kind that isn't in the library (it shows a placeholder)", async () => {
    const list = await load([rec({ kind: "retired-thing" })])
    expect(list).toHaveLength(1)
    expect(libraryEntry("retired-thing")).toBeUndefined()
  })
  it("drops one with a bad kind or props", async () => {
    const list = await load([
      rec({ kind: "Bad Kind" }),
      rec({ id: "ef56ab78", props: { label: 3 } }),
      rec({ id: "cd34ef56", w: -4 }),
    ])
    expect(list).toHaveLength(0)
  })
})

describe("swapping a component for another (swapProps)", () => {
  const get = (id: string) => libraryEntry(id)!
  it("keeps a label across components, even when it's called a title", () => {
    expect(swapProps(get("button"), get("badge"), { label: "Save" })).toEqual({
      label: "Save",
    })
    expect(swapProps(get("button"), get("card"), { label: "Save" })).toEqual({
      title: "Save",
    })
  })
  it("keeps a choice only when the new component has that option", () => {
    // Badge has a "secondary" variant too, so it carries over…
    expect(
      swapProps(get("button"), get("badge"), { variant: "secondary" })
    ).toEqual({ variant: "secondary" })
    // …but Alert has only "default" and "destructive", so it falls back.
    expect(
      swapProps(get("button"), get("alert"), { variant: "secondary" })
    ).toEqual({})
    expect(
      swapProps(get("button"), get("button"), { variant: "ghost", size: "lg" })
    ).toEqual({ variant: "ghost", size: "lg" })
  })
  it("drops props of a different kind or that the new one lacks", () => {
    expect(
      swapProps(get("button"), get("checkbox"), {
        label: "Save",
        disabled: true,
      })
    ).toEqual({ disabled: true })
  })
  it("starts clean when the old component is gone", () => {
    expect(swapProps(undefined, get("badge"), { label: "x" })).toEqual({})
  })
  it("every swap result is a valid props object for the new entry", () => {
    for (const a of LIBRARY)
      for (const b of LIBRARY) {
        const out = swapProps(a, b, withDefaults(a, {}))
        expect(readProps(out)).not.toBeNull()
        for (const k of Object.keys(out))
          expect(b.props.some((d) => d.name === k)).toBe(true)
      }
  })
})

import { describe, expect, it } from "vitest"

import { jsxAttr } from "./export"
import { loadEdits } from "./edits-storage"
import {
  attrChanges,
  isComponentPart,
  isInstance,
  shownProps,
  styleAllowed,
} from "./instances"

// Enough of an element for the checks: its source tags.
const el = (src: string, layer: string) =>
  ({
    getAttribute: (n: string) =>
      n === "data-src" ? src : n === "data-layer" ? layer : null,
  }) as unknown as Element

describe("components the code uses (instances.ts)", () => {
  const badge = el("app/card.tsx:47:10", "Badge")
  const div = el("app/card.tsx:36:6", "div")
  const part = el(
    "components/ui/progress.tsx:20:5",
    "ProgressPrimitive.Indicator"
  )
  const placed = el("canvas-component/ab12.tsx:1:1", "Button")
  const snapshot = el("canvas-import/cd34/app/page.tsx:3:4", "Button")

  it("tells a component's call site, its insides and other elements apart", () => {
    expect(isInstance(badge)).toBe(true)
    expect(isInstance(div)).toBe(false)
    expect(isComponentPart(part)).toBe(true)
    expect(isComponentPart(el("src/components/ui/x.tsx:1:2", "div"))).toBe(true)
    expect(isComponentPart(badge)).toBe(false)
    // Canvas-made and snapshot elements keep their own rules.
    expect(isInstance(placed) || isComponentPart(placed)).toBe(false)
    expect(isInstance(snapshot)).toBe(false)
  })

  it("lets a component keep opacity only, and its insides nothing", () => {
    expect(styleAllowed(badge, "opacity")).toBe(true)
    expect(styleAllowed(badge, "padding-x")).toBe(false)
    expect(styleAllowed(part, "opacity")).toBe(false)
    expect(styleAllowed(div, "padding-x")).toBe(true)
    expect(styleAllowed(placed, "padding-x")).toBe(true)
  })

  it("previews by changing only the attributes that differ", () => {
    const from = {
      class: "a b",
      "data-variant": "default",
      "data-src": "x",
      style: "y",
    }
    const to = {
      class: "a c",
      "data-variant": "secondary",
      disabled: "",
      "data-src": "z",
    }
    expect(attrChanges(from, to)).toEqual({
      class: "a c",
      "data-variant": "secondary",
      disabled: "",
    })
    expect(attrChanges(to, from)).toEqual({
      class: "a b",
      "data-variant": "default",
      disabled: null,
    })
  })

  it("shows the plain props a component is given, not its plumbing", () => {
    const props = {
      value: 75,
      tone: "warning",
      open: false,
      className: "w-full",
      children: "x",
      "data-src": "a.tsx:1:2",
      "aria-label": "Done",
      onClick: () => {},
      items: [1, 2],
    }
    expect(shownProps(props)).toEqual([
      ["value", "75"],
      ["tone", "warning"],
      ["open", "false"],
    ])
  })

  it("writes a prop edit as a JSX attribute", () => {
    expect(jsxAttr("variant", "secondary")).toBe('variant="secondary"')
    expect(jsxAttr("disabled", true)).toBe("disabled")
    expect(jsxAttr("disabled", false)).toBe("disabled={false}")
  })

  it("keeps a saved prop edit and drops a malformed one", () => {
    const record = {
      src: "app/card.tsx:47:10",
      control: "prop-variant",
      label: "Variant",
      tag: "span",
      layer: "Badge",
      item: "card",
      props: {},
      from: "default",
      to: "secondary",
    }
    window.localStorage.setItem(
      "edits:props",
      JSON.stringify({
        v: 1,
        stale: [],
        records: [
          { ...record, prop: { name: "variant", value: "secondary" } },
          {
            ...record,
            control: "prop-disabled",
            prop: { name: "disabled", value: true },
          },
          {
            ...record,
            control: "prop-x",
            prop: { name: "on-click", value: "x" },
          },
          { ...record, control: "prop-y", prop: { name: "size", value: 3 } },
          {
            ...record,
            control: "prop-z",
            props: { padding: "4px" },
            prop: { name: "size", value: "lg" },
          },
        ],
      })
    )
    const kept = loadEdits("edits:props").records
    expect(kept.map((r) => r.prop)).toEqual([
      { name: "variant", value: "secondary" },
      { name: "disabled", value: true },
    ])
  })
})

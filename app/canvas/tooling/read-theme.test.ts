import { describe, expect, it } from "vitest"

import { appColors, merge } from "../editor/tokens"
import { measure, readTheme } from "./read-theme.cjs"

describe("measure", () => {
  it("works out px, rem and calc()", () => {
    expect(measure("0.5rem")).toEqual({ n: 8, unit: "px" })
    expect(measure("calc(0.625rem - 4px)")).toEqual({ n: 6, unit: "px" })
    expect(measure("calc(0.625rem * 0.6)")).toEqual({ n: 6, unit: "px" })
    expect(measure("calc(1.75 / 1.25)")).toEqual({ n: 1.4, unit: "" })
    expect(measure("clamp(1rem, 2vw, 3rem)")).toBeNull()
    expect(measure("2em")).toBeNull()
  })
})

describe("readTheme", () => {
  const theme = readTheme(`
    /* --color-old: red; */
    :root { --radius: 0.5rem; --primary: oklch(0.5 0.2 250); }
    .dark { --primary: white; }
    @theme inline {
      --color-primary: var(--primary);
      --radius-md: calc(var(--radius) - 2px);
      --color-*: initial;
    }
    @theme {
      --color-brand-500: #1255cc;
      --shadow-card: 0 1px 2px #0003;
      --text-title: 1.25rem;
      --text-title--line-height: calc(1.75 / 1.25);
      --text-title--font-weight: 600;
      --text-note: 11px;
      --spacing: 0.3125rem;
      --spacing-gutter: 1.5rem;
      @keyframes spin { to { --color-nope: red; } }
    }
  `)

  it("names colours as their classes, by a variable that's in the page", () => {
    expect(theme.colors).toEqual([
      { name: "primary", cssVar: "--primary" },
      { name: "brand-500", cssVar: "--color-brand-500" },
    ])
    expect(theme.fallbacks).toEqual({
      "--color-brand-500": "#1255cc",
      "--shadow-card": "0 1px 2px #0003",
    })
    expect(appColors(theme).map((c) => [c.group, c.label])).toEqual([
      ["Theme", "primary"],
      ["Brand", "brand-500"],
    ])
  })

  it("works out radii, spacing and text sizes", () => {
    expect(theme.radii).toEqual([{ name: "md", value: "6px" }])
    expect(theme.spacing).toBe(5)
    expect(theme.steps).toEqual([{ name: "gutter", value: "24px" }])
    expect(theme.text).toEqual([
      {
        name: "title",
        size: "20px",
        weight: 600,
        lineHeight: "1.4",
        tracking: null,
      },
      {
        name: "note",
        size: "11px",
        weight: null,
        lineHeight: null,
        tracking: null,
      },
    ])
  })
})

describe("merge", () => {
  it("adds the file's entries the app lacks, or leaves them out", () => {
    const key = (s: string) => s
    expect(merge(["a"], ["a", "b"], key, true)).toEqual(["a", "b"])
    expect(merge(["a"], ["a", "b"], key, false)).toEqual(["a"])
  })
})

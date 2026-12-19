import { describe, expect, it } from "vitest"

import { parseTyped, rank, score } from "./command-rank"

const cmds = [
  { label: "Add Button", words: "insert component" },
  { label: "Swap with Badge", words: "replace component" },
  { label: "Auto layout", words: "stack flex" },
  { label: "Align left" },
  { label: "Toggle rulers", words: "guides" },
]

describe("quick-action search (command-rank.ts)", () => {
  it("returns everything, in order, for an empty query", () => {
    expect(rank(cmds, "  ")).toEqual(cmds)
  })
  it("needs every word to match", () => {
    expect(rank(cmds, "add button").map((c) => c.label)).toEqual(["Add Button"])
    expect(rank(cmds, "add nothing")).toEqual([])
  })
  it("ranks the start of a name above the middle, and a name above keywords", () => {
    const out = rank(cmds, "al").map((c) => c.label)
    expect(out[0]).toBe("Align left")
    // "component" is only a keyword for the first two.
    expect(rank(cmds, "component").map((c) => c.label)).toEqual([
      "Add Button",
      "Swap with Badge",
    ])
  })
  it("matches the start of a later word better than inside one", () => {
    expect(score({ label: "Swap with Badge" }, "bad")).toBeGreaterThan(
      score({ label: "Aabadge" }, "bad")
    )
  })
  it("falls back to letters in order, and is case-insensitive", () => {
    expect(rank(cmds, "ATLT").map((c) => c.label)).toEqual(["Auto layout"])
    expect(rank(cmds, "RULERS").length).toBe(1)
    expect(rank(cmds, "zzz")).toEqual([])
  })
  it("matches keywords the name doesn't have", () => {
    expect(rank(cmds, "flex").map((c) => c.label)).toEqual(["Auto layout"])
  })
})

describe("commands typed in the search box (parseTyped)", () => {
  it("reads a scale", () => {
    expect(parseTyped("150%")).toEqual({ kind: "scale", factor: 1.5 })
    expect(parseTyped("2x")).toEqual({ kind: "scale", factor: 2 })
    expect(parseTyped("Scale by 0.5×")).toEqual({ kind: "scale", factor: 0.5 })
    expect(parseTyped("scale 200 %")).toEqual({ kind: "scale", factor: 2 })
  })
  it("reads an opacity", () => {
    expect(parseTyped("opacity 40")).toEqual({ kind: "opacity", value: 0.4 })
    expect(parseTyped("25% opacity")).toEqual({ kind: "opacity", value: 0.25 })
  })
  it("ignores everything else, and numbers out of range", () => {
    expect(parseTyped("add button")).toBeNull()
    expect(parseTyped("0%")).toBeNull()
    expect(parseTyped("9000%")).toBeNull()
    expect(parseTyped("opacity 150")).toBeNull()
    expect(parseTyped("")).toBeNull()
  })
})

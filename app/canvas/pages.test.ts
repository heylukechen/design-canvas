import { beforeEach, describe, expect, it } from "vitest"

import {
  copyPageData,
  deletePageData,
  imageIdsOf,
  MAIN,
  PAGES_KEY,
  prefixFor,
  readPagesDoc,
} from "./pages-store"

const storage = window.localStorage
beforeEach(() => storage.clear())

describe("page prefixes (pages-store.ts)", () => {
  it("keeps page 1 on the canvas's original keys", () => {
    expect(prefixFor(MAIN)).toBe("design-canvas:")
  })
  it("gives each other page keys of its own", () => {
    expect(prefixFor("ab12cd34")).toBe("design-canvas:p:ab12cd34:")
  })
})

describe("the pages document", () => {
  it("starts with one page that shows the cards", () => {
    expect(readPagesDoc(null)).toEqual({
      current: MAIN,
      list: [{ id: MAIN, name: "Page 1", cards: true }],
    })
  })
  it("reads a saved list and its current page", () => {
    const doc = readPagesDoc({
      v: 1,
      current: "ab12cd34",
      list: [
        { id: MAIN, name: "Page 1", cards: true },
        { id: "ab12cd34", name: "Ideas", cards: false },
      ],
    })
    expect(doc.current).toBe("ab12cd34")
    expect(doc.list).toHaveLength(2)
  })
  it("drops pages that are malformed or repeated, and falls back to the first", () => {
    const doc = readPagesDoc({
      v: 1,
      current: "gone",
      list: [
        { id: "Bad Id", name: "x", cards: true },
        { id: "ab12cd34", name: "", cards: true },
        { id: "ab12cd34", name: "Ideas", cards: "yes" },
        { id: "ab12cd34", name: "Ideas", cards: false },
        { id: "ab12cd34", name: "Again", cards: false },
      ],
    })
    expect(doc.list).toEqual([{ id: "ab12cd34", name: "Ideas", cards: false }])
    expect(doc.current).toBe("ab12cd34")
  })
  it("keeps the code cards taken off a page, and only what looks like their ids", () => {
    const doc = readPagesDoc({
      v: 1,
      current: MAIN,
      list: [
        {
          id: MAIN,
          name: "Page 1",
          cards: true,
          hidden: [
            "profile-card",
            "profile-card",
            "Not An Id",
            7,
            "settings-panel",
          ],
        },
        { id: "ab12cd34", name: "Ideas", cards: true, hidden: "all" },
      ],
    })
    expect(doc.list).toEqual([
      {
        id: MAIN,
        name: "Page 1",
        cards: true,
        hidden: ["profile-card", "settings-panel"],
      },
      { id: "ab12cd34", name: "Ideas", cards: true },
    ])
  })
  it("starts over when the version is unknown", () => {
    expect(readPagesDoc({ v: 9, list: [] }).list[0]!.id).toBe(MAIN)
  })
})

describe("what a page keeps", () => {
  const put = (key: string, value: string) => storage.setItem(key, value)

  it("copies every key of a page, including Figma clipboards, to another", () => {
    put("design-canvas:shapes", "S")
    put("design-canvas:edits", "E")
    put("design-canvas:figma-raw:aaaa1111", "F")
    put("design-canvas:tools", "T")
    copyPageData(storage, MAIN, "ab12cd34")
    const to = prefixFor("ab12cd34")
    expect(storage.getItem(`${to}shapes`)).toBe("S")
    expect(storage.getItem(`${to}edits`)).toBe("E")
    expect(storage.getItem(`${to}figma-raw:aaaa1111`)).toBe("F")
    // The tool state is shared, not copied.
    expect(storage.getItem(`${to}tools`)).toBe(null)
  })
  it("deletes only that page's keys", () => {
    put("design-canvas:shapes", "S")
    put(`${prefixFor("ab12cd34")}shapes`, "X")
    put(`${prefixFor("ab12cd34")}figma-raw:aaaa1111`, "F")
    deletePageData(storage, "ab12cd34")
    expect(storage.getItem(`${prefixFor("ab12cd34")}shapes`)).toBe(null)
    expect(storage.getItem(`${prefixFor("ab12cd34")}figma-raw:aaaa1111`)).toBe(
      null
    )
    expect(storage.getItem("design-canvas:shapes")).toBe("S")
  })
  it("knows the image files any page points at", () => {
    put(
      PAGES_KEY,
      JSON.stringify({
        v: 1,
        current: MAIN,
        list: [
          { id: MAIN, name: "Page 1", cards: true },
          { id: "ab12cd34", name: "Ideas", cards: false },
        ],
      })
    )
    put(
      "design-canvas:images",
      JSON.stringify({ v: 1, list: [{ id: "img00001" }] })
    )
    put(
      `${prefixFor("ab12cd34")}images`,
      JSON.stringify({ v: 1, list: [{ id: "img00002" }, { id: "img00001" }] })
    )
    expect([...imageIdsOf(storage)].sort()).toEqual(["img00001", "img00002"])
  })
  it("keeps the files shapes use as their fill", () => {
    put(
      "design-canvas:shapes",
      JSON.stringify({
        v: 1,
        list: [
          { id: "shape001", fillImage: { file: "fill0001", name: "a.png" } },
        ],
      })
    )
    expect([...imageIdsOf(storage)]).toContain("fill0001")
  })
})

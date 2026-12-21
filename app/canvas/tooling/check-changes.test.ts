import { describe, expect, it } from "vitest"

import { locate, parseChangeList, report, rootOf } from "./check-changes.mjs"

const CARD = [
  "export function Card() {", //                           1
  "  return (", //                                         2
  '    <article className="p-4">', //                      3
  "      <CardHeader>", //                                 4
  '        <Button variant="ghost">Edit</Button>', //      5
  "      </CardHeader>", //                                6
  "    </article>", //                                     7
  "  )", //                                                8
  "}", //                                                  9
].join("\n")

// Two lines added above the card since the change list was saved.
const MOVED = `import { Button } from "./button"\n\n${CARD}`

const LIST = `# Canvas changes · 21 Dec 2026, 20:31

## card.tsx:3 · \`<article>\` in "Card"

Source: \`app/card.tsx:3:6\` · \`<article>\`

| Change | From | To | CSS |
| --- | --- | --- | --- |
| Padding | 4 · 16px | 6 · 24px | \`padding: var(--spacing-6)\` |

## card.tsx:5 · \`<Button>\` in "Card"

Source: \`app/card.tsx:5:10\` · \`<Button>\`

| Change | From | To | CSS |
| --- | --- | --- | --- |
| Text | “Edit” | “Change” | — |

## New images

- \`ab12-photo.png\` (1200 × 800 original) in "Card", shown at 300 × 200 px — fit: cover

## New shapes

- Rectangle 1 (rectangle), 100 × 80 px, image fill: bg (cover; file cd34-bg.jpg), on the canvas — default look

## Not found in the current code

These were saved against lines that have since moved or changed.

### old.tsx:12 · \`<CardFooter>\` in "Card"

Source: \`app/old.tsx:12:7\` · \`<CardFooter>\`

| Change | From | To | CSS |
| --- | --- | --- | --- |
| Gap | 2 · 8px | 4 · 16px | \`gap: var(--spacing-4)\` |

## Notes

### Card

- Note on Button: “Make this the primary action”
`

describe("check-changes", () => {
  it("reads each source line, its tag, and the images", () => {
    const { entries, images } = parseChangeList(LIST)
    expect(entries.map((e) => [e.src, e.tag, e.stale])).toEqual([
      ["app/card.tsx:3:6", "article", false],
      ["app/card.tsx:5:10", "Button", false],
      ["app/old.tsx:12:7", "CardFooter", true],
    ])
    expect(images).toEqual(["ab12-photo.png", "cd34-bg.jpg"])
  })

  it("reads a line saved before tags were recorded", () => {
    const { entries } = parseChangeList("Source: `app/a.tsx:1:2`\n")
    expect(entries[0]).toMatchObject({ line: 1, col: 2, tag: null })
  })

  it("finds a tag where it was, or where it moved", () => {
    const [article, button] = parseChangeList(LIST).entries
    expect(locate(CARD, article!)).toEqual({ status: "ok" })
    expect(locate(CARD, button!)).toEqual({ status: "ok" })
    expect(locate(MOVED, article!)).toEqual({
      status: "moved",
      line: 5,
      col: 6,
      of: 1,
    })
    expect(locate(null, article!)).toEqual({ status: "no-file" })
  })

  it("doesn't take a longer name for the tag", () => {
    const card = { ...parseChangeList(LIST).entries[0]!, tag: "Card" }
    // <CardHeader> starts with <Card but isn't one.
    expect(locate(CARD, card)).toEqual({ status: "gone" })
  })

  it("picks the nearest of several", () => {
    const text = ["<div>", "<div>", "<p>", "", "", "", "<div>"].join("\n")
    const entry = parseChangeList("Source: `a.tsx:6:2` · `<div>`").entries[0]!
    expect(locate(text, entry)).toEqual({
      status: "moved",
      line: 7,
      col: 2,
      of: 3,
    })
  })

  it("reports each file bottom-up, with what moved and what's missing", () => {
    const files: Record<string, string> = { "app/card.tsx": MOVED }
    const out = report(
      LIST,
      (f) => files[f] ?? null,
      (name) => name === "ab12-photo.png"
    )
    const lines = out.split("\n")
    const button = lines.findIndex((l) => l.includes("<Button>"))
    const article = lines.findIndex((l) => l.includes("<article>"))
    expect(button).toBeLessThan(article)
    expect(lines[button]).toContain("moved: now :7:10")
    expect(out).toContain(
      ":12:7  <CardFooter>  file not found (saved as not found)"
    )
    expect(out).toContain("Not saved: cd34-bg.jpg")
    expect(out).toContain("3 source lines: 2 moved, 1 in a missing file.")
  })

  it("says when a moved edit lands on a tag another edit names", () => {
    const list = "Source: `a.tsx:1:2` · `<p>`\nSource: `a.tsx:9:2` · `<p>`\n"
    const out = report(
      list,
      () => "<p>",
      () => true
    )
    expect(out).toContain(":1:2  <p>  ok")
    expect(out).toContain("another edit here names that tag too")
  })

  it("finds the app's folder from where the list is saved", () => {
    expect(rootOf("/x/app/canvas-changes/a.md")).toBe("/x/app")
    expect(rootOf("/x/app/canvas-changes/applied/a.md")).toBe("/x/app")
  })
})

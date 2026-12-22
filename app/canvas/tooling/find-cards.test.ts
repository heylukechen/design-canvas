import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"

import { cardsOf, uniqueCards } from "../cards"
import { placeCards } from "../place-cards"
import {
  cardId,
  cardModule,
  exportOrder,
  projectFiles,
  projectFolders,
} from "./find-cards.cjs"

describe("finding card files", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-cards-"))
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

  it("finds *.canvas.tsx in the app's own folders only", () => {
    for (const f of [
      "components/a.canvas.tsx",
      "app/(shop)/b.canvas.tsx",
      "components/a.tsx",
      "node_modules/x/c.canvas.tsx",
      ".next/d.canvas.tsx",
    ]) {
      fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true })
      fs.writeFileSync(path.join(root, f), "export default function A() {}")
    }
    const files = projectFolders(root).flatMap((d) =>
      projectFiles(d, /\.canvas\.tsx$/)
    )
    expect(files.map((f) => path.relative(root, f))).toEqual([
      "app/(shop)/b.canvas.tsx",
      "components/a.canvas.tsx",
    ])
    const text = cardModule(root, path.join(root, "app/canvas"), files)
    expect(text).toContain('from "../(shop)/b.canvas"')
    expect(text).toContain('from "../../components/a.canvas"')
    expect(text).toContain('id: "components-a"')
  })

  it("makes an id from the path, short enough to store", () => {
    expect(cardId("src/components/PricingTable.canvas.tsx")).toBe(
      "components-pricing-table"
    )
    const long = `${"deep/".repeat(20)}card.canvas.tsx`
    expect(cardId(long).length).toBeLessThanOrEqual(40)
    expect(cardId(long)).not.toBe(cardId(`x/${long}`))
  })

  it("keeps exports in the order they're written", () => {
    expect(
      exportOrder(
        "export const card = {}\nexport default function X() {}\nexport function Loading() {}\nexport const Empty = () => null"
      )
    ).toEqual(["card", "default", "Loading", "Empty"])
  })
})

describe("cards from a file", () => {
  const C = () => null
  const file = {
    id: "components-pricing-table",
    file: "components/pricing-table.canvas.tsx",
    order: ["default", "Loading", "Empty"],
  }

  it("makes one per component, named for the file and the state", () => {
    const cards = cardsOf({
      ...file,
      module: {
        default: C,
        Empty: C,
        Loading: C,
        helper: C,
        card: { width: 200 },
      },
    })
    expect(cards.map((c) => [c.id, c.name, c.width])).toEqual([
      ["components-pricing-table", "Pricing table", 200],
      ["components-pricing-table-loading", "Pricing table · Loading", 200],
      ["components-pricing-table-empty", "Pricing table · Empty", 200],
    ])
  })

  it("takes the file's own id, and leaves out a second card with one id", () => {
    const [card] = cardsOf({
      ...file,
      module: { default: C, card: { id: "plans" } },
    })
    expect(card?.id).toBe("plans")
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    expect(uniqueCards([card!, { ...card!, name: "Other" }])).toEqual([card])
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })
})

describe("placing new cards", () => {
  const size = { w: 300, h: 100 }

  it("puts one file's cards on a row, below what's there", () => {
    const out = placeCards(
      [{ x: 0, y: 0, w: 360, h: 240 }],
      [
        { id: "a", group: "f", ...size },
        { id: "b", group: "f", ...size },
      ]
    )
    expect(out).toEqual({ a: { x: 0, y: 288 }, b: { x: 348, y: 288 } })
  })

  it("adds a file's new card at the end of its row, if there's room", () => {
    const first = { x: 0, y: 0, ...size, group: "f" }
    const card = { id: "b", group: "f", ...size }
    expect(placeCards([first], [card]).b).toEqual({ x: 348, y: 0 })
    const blocked = placeCards([first, { x: 400, y: 50, ...size }], [card])
    expect(blocked.b).toEqual({ x: 0, y: 198 })
  })
})

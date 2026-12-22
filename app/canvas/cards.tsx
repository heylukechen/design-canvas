import * as React from "react"

import { FOUND, type FoundFile } from "./found-cards"
import { CANVAS_ITEMS, type CanvasItem } from "./registry"

// Every card written in code: the ones listed in registry.tsx, then one for
// each component a *.canvas.tsx file exports, wherever the file is.

/** What a *.canvas.tsx file can say about its cards: `export const card = {…}`. */
export type CardOptions = {
  /** Kept when the file is renamed or moved, so its saved position is too. */
  id?: string
  name?: string
  width?: number
  height?: number | "auto"
}

/** A card with no x and y is placed by the canvas (place-cards.ts). */
export type Card = Omit<CanvasItem, "x" | "y"> & {
  x?: number
  y?: number
  /** Cards from one file sit side by side. */
  group?: string
}

const WIDTH = 360
// What a page's storage takes for a card's id (CARD_ID in pages-store.ts).
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/
const MAX_ID = 60

const kebab = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")

const words = (name: string) => {
  const w = kebab(name).replace(/-/g, " ").trim()
  return w.charAt(0).toUpperCase() + w.slice(1)
}

const isSize = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v > 0

/** A function, or what memo and forwardRef return. */
const isComponent = (v: unknown): v is React.ComponentType =>
  typeof v === "function" ||
  (typeof v === "object" && v !== null && "$$typeof" in v && "type" in v) ||
  (typeof v === "object" && v !== null && "$$typeof" in v && "render" in v)

/** The cards of one file: its default export, and each capitalised one. */
export function cardsOf({ id, file, order, module }: FoundFile): Card[] {
  const raw = module.card
  const options = (raw && typeof raw === "object" ? raw : {}) as CardOptions
  const base = options.id && ID.test(options.id) ? options.id : id
  const title =
    options.name ||
    words(file.replace(/^.*\//, "").replace(/\.canvas\.tsx$/, ""))
  const names = [...new Set([...order, ...Object.keys(module)])].filter(
    (n) => (n === "default" || /^[A-Z]/.test(n)) && isComponent(module[n])
  )
  return names.map((n) => {
    const Preview = module[n] as React.ComponentType
    return {
      id: (n === "default" ? base : `${base}-${kebab(n)}`).slice(0, MAX_ID),
      name:
        n === "default" || names.length === 1
          ? title
          : `${title} · ${words(n)}`,
      render: () => <Preview />,
      width: isSize(options.width) ? options.width : WIDTH,
      height: isSize(options.height) ? options.height : "auto",
      group: base,
    }
  })
}

/** The first card keeps an id two of them share; the other is left out. */
export function uniqueCards(cards: Card[]): Card[] {
  const seen = new Set<string>()
  return cards.filter((card) => {
    if (seen.has(card.id)) {
      console.warn(
        `Canvas: two cards have the id "${card.id}", so "${card.name}" is left out. Give its file an id: export const card = { id: "…" }`
      )
      return false
    }
    seen.add(card.id)
    return true
  })
}

export const CARDS: Card[] = uniqueCards([
  ...CANVAS_ITEMS,
  ...FOUND.flatMap(cardsOf),
])

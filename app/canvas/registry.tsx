import type * as React from "react"

import { ExampleCard } from "./previews/example-card"

/**
 * Everything on the canvas. Add, rename or remove an item here — the camera
 * and gesture code never needs to change. `id` is stable (saved positions key
 * on it); `name` is what the label shows and copies.
 */
export type CanvasItem = {
  id: string
  name: string
  /** Rendered with safe mock data only — no real requests or writes. */
  render: () => React.ReactNode
  /** Initial position in canvas px, used until the item is moved. */
  x: number
  y: number
  /** The preview's intended frame. `height: "auto"` sizes to content. */
  width: number
  height: number | "auto"
}

// A card written in code is added here (see "Add a card" in README.md);
// everything else on the canvas is what people place there. A person can take
// a card off a page (the ✕ beside its name) and put it back from View → Code
// cards on this page; which cards a page shows is kept with the page
// (pages-store.ts), not here.
//
// Ids are for good: saved layouts key on them, so don't give a removed card's
// id to a different card.
export const CANVAS_ITEMS: CanvasItem[] = [
  {
    id: "example-card",
    name: "Example card",
    render: () => <ExampleCard />,
    x: 0,
    y: 0,
    width: 360,
    height: "auto",
  },
]

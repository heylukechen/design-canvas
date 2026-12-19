"use client"

// The code cards this page shows: all of them, the ones not taken off it, or
// none on a page that hides them (pages-store.ts). The server renders with
// all of them, so the first render does too, and a page without them settles
// a moment later.

import * as React from "react"

import { pages } from "./pages-store"
import { CANVAS_ITEMS } from "./registry"

export function useCanvasItems() {
  const version = React.useSyncExternalStore(
    pages.subscribe,
    pages.getVersion,
    () => -1
  )
  return React.useMemo(() => {
    if (version === -1) return CANVAS_ITEMS
    const page = pages.current
    if (!page.cards) return []
    const hidden = new Set(page.hidden ?? [])
    return hidden.size
      ? CANVAS_ITEMS.filter((item) => !hidden.has(item.id))
      : CANVAS_ITEMS
  }, [version])
}

/**
 * Take a code card off the page in view. When it was the last one showing,
 * the page simply stops showing code cards, which is what View → Code cards
 * on this page says and undoes.
 */
export function removeCard(id: string) {
  const page = pages.current
  const hidden = new Set([...(page.hidden ?? []), id])
  if (CANVAS_ITEMS.every((item) => hidden.has(item.id)))
    pages.setCards(page.id, false)
  else pages.hideCard(page.id, id)
}

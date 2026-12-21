"use client"

// Screen sizes (View menu): one canvas item rendered at phone, tablet and
// desktop widths side by side, live and editable like the canvas.

import { X } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

import { CANVAS_ITEMS } from "../registry"
import { useCanvasItems } from "../use-canvas-items"
import { editor } from "./editor-store"
import { ownText, setOwnText } from "./own-text"
import { PANEL, inset, leftEdge, rightPanelShown, tools } from "./tools-store"

const SIZES = [
  { label: "Phone S", width: 320 },
  { label: "Phone", width: 375 },
  { label: "Tablet", width: 768 },
  { label: "Desktop", width: 1280 },
]

/**
 * One canvas item rendered at several widths side by side, at 100%. The
 * copies are live like the canvas: selectable in edit mode, restyled by
 * every edit, and showing the words as retyped on the canvas.
 */
export function ScreenSizes({ item }: { item: string }) {
  const items = useCanvasItems()
  const entry = CANVAS_ITEMS.find((i) => i.id === item)
  const root = React.useRef<HTMLDivElement>(null)
  const version = React.useSyncExternalStore(
    editor.subscribe,
    editor.getVersion,
    () => 0
  )

  // Copies mount fresh, so bring the current style edits onto them.
  React.useEffect(() => {
    if (root.current) editor.reapply(root.current)
  }, [item])

  // Retyped words live on the canvas card's own elements (a text edit is
  // made on one element, not its whole source line), so copy them across:
  // same source line, same place in the card.
  React.useEffect(() => {
    const card = document.querySelector(
      `[data-canvas-item="${CSS.escape(item)}"]`
    )
    if (!card || !root.current) return
    // The preview's own elements only: not the card's frame and label (the
    // canvas's own code, tagged in dev) nor shapes and texts drawn on it —
    // none of those are in the copies.
    const from = [...card.querySelectorAll("[data-src]")].filter(
      (el) =>
        !/^app\/canvas\/(?!previews\/)/.test(
          el.getAttribute("data-src") ?? ""
        ) &&
        !el.closest(
          "[data-canvas-text], [data-canvas-shape], [data-canvas-image]"
        )
    )
    for (const copy of root.current.querySelectorAll("[data-canvas-copy]")) {
      const to = [...copy.querySelectorAll("[data-src]")]
      if (to.length !== from.length) continue
      from.forEach((el, i) => {
        const words = ownText(el)
        const target = to[i]!
        if (
          words &&
          target.getAttribute("data-src") === el.getAttribute("data-src") &&
          ownText(target) !== words
        )
          setOwnText(target, words)
      })
    }
  }, [item, version])

  if (!entry) return null
  const right = rightPanelShown(editor.enabled) ? 12 + PANEL + 12 : 12
  // Below the toolbar, which sits under the rulers when they're on.
  const top = inset() + 48
  return (
    <section
      aria-label="Screen sizes"
      className="fixed bottom-16 z-[44] flex flex-col overflow-hidden rounded-[10px] border border-border bg-background shadow-md"
      style={{ right, top, left: leftEdge() }}
    >
      <header className="flex items-center gap-2 border-b border-border px-3 py-2">
        <h2 className="type-label-md">Screen sizes</h2>
        <Select value={item} onValueChange={(id) => tools.showSizes(id)}>
          <SelectTrigger size="sm" className="w-56" aria-label="Canvas item">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((i) => (
              <SelectItem key={i.id} value={i.id}>
                {i.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="flex-1" />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Close screen sizes"
          onClick={() => tools.showSizes(null)}
        >
          <X />
        </Button>
      </header>
      <div
        ref={root}
        className="flex flex-1 items-start gap-8 overflow-auto bg-muted p-6"
      >
        {SIZES.map((size) => (
          <figure key={size.width} className="flex shrink-0 flex-col gap-2">
            <figcaption className="type-small text-muted-foreground">
              {size.label} · {size.width}px
            </figcaption>
            <div data-canvas-copy={entry.id} style={{ width: size.width }}>
              {entry.render()}
            </div>
          </figure>
        ))}
      </div>
    </section>
  )
}

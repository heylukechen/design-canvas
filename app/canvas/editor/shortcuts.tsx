"use client"

import * as React from "react"

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

// The canvas's keyboard shortcuts, in one sheet (? opens it), grouped as
// Figma's are. Kept beside the code that handles them: canvas-editor.tsx
// (edit, arrange, view) and annotations.tsx (tools).

let open = false
const listeners = new Set<() => void>()
export const shortcuts = {
  open() {
    open = true
    listeners.forEach((fn) => fn())
  },
  close() {
    open = false
    listeners.forEach((fn) => fn())
  },
}

const GROUPS: { title: string; rows: [string, string][] }[] = [
  {
    title: "Tools",
    rows: [
      ["Move", "V"],
      ["Hand (or hold Space and drag)", "H"],
      ["Frame", "F"],
      ["Rectangle · Ellipse · Line", "R · O · L"],
      ["Text", "T"],
      ["Image", "I"],
      ["Assets (components)", "⇧I"],
      ["Section · Scale", "⇧S · K"],
      ["Quick actions (search everything)", "⌘K or ⌘/"],
      ["Pen · Arrow · Box · Note (Annotate)", "P · A · B · N"],
    ],
  },
  {
    title: "Select",
    rows: [
      ["Select several", "Drag on the canvas, or ⇧ click"],
      ["Select all", "⌘A"],
      ["Search layers", "⌘F"],
      ["Next · previous layer beside it", "Tab · ⇧Tab"],
      ["Select a child · the parent", "Enter · ⇧Enter"],
      ["Clear the selection", "Esc"],
    ],
  },
  {
    title: "Move and resize",
    rows: [
      ["Nudge 1 · 10", "Arrows · ⇧ Arrows"],
      ["Keep to one axis while dragging", "⇧"],
      ["Drag without snapping", "⌃ or ⌘"],
      ["Drag out a copy", "⌥ drag"],
      ["Resize from the centre", "⌥ drag a handle"],
      ["Keep proportions", "⇧ drag a corner"],
    ],
  },
  {
    title: "Edit",
    rows: [
      ["Copy · Paste · Duplicate", "⌘C · ⌘V · ⌘D"],
      ["Paste in place", "⇧⌘V"],
      ["Copy · Paste properties", "⌥⌘C · ⌥⌘V"],
      ["Copy the layer as a PNG", "⇧⌘C"],
      ["Opacity 10–90% · 100%", "1–9 · 0"],
      ["Delete", "⌫"],
      ["Undo · Redo", "⌘Z · ⇧⌘Z"],
      ["Edit text", "Double-click"],
      ["New line in a text you made", "⇧Enter while typing"],
    ],
  },
  {
    title: "Arrange",
    rows: [
      ["Group · Frame selection", "⌘G · ⌥⌘G"],
      ["Ungroup", "⇧⌘G"],
      ["Auto layout · Remove it", "⇧A · ⇧⌥A"],
      ["Bring to front · Send to back", "] · ["],
      ["Align left · centre · right", "⌥A · ⌥H · ⌥D"],
      ["Align top · middle · bottom", "⌥W · ⌥V · ⌥S"],
      ["Distribute horizontally · vertically", "⌃⌥H · ⌃⌥V"],
      ["Lock · Hide", "⇧⌘L · ⇧⌘H"],
    ],
  },
  {
    title: "View",
    rows: [
      ["Zoom in · out", "+ · −, or ⌘ scroll"],
      ["Zoom to fit · selection · 100%", "⇧1 · ⇧2 · ⇧0"],
      ["Rulers and guides", "⇧R"],
      ["Layout grids", "⇧G"],
      ["X-ray", "X"],
      ["Preview", "E"],
      ["Measure", "Hold ⌥"],
      ["This sheet", "?"],
    ],
  },
]

export function ShortcutsSheet() {
  const isOpen = React.useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => open,
    () => false
  )
  return (
    <Dialog open={isOpen} onOpenChange={(o) => !o && shortcuts.close()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
        </DialogHeader>
        <div className="grid max-h-[70vh] gap-x-10 gap-y-6 overflow-y-auto sm:grid-cols-2">
          {GROUPS.map((g) => (
            <section key={g.title} className="flex flex-col gap-2">
              <h3 className="text-xs font-medium text-muted-foreground">
                {g.title}
              </h3>
              <dl className="flex flex-col gap-1.5">
                {g.rows.map(([what, keys]) => (
                  <div
                    key={what}
                    className="text-sm flex items-baseline justify-between gap-4"
                  >
                    <dt>{what}</dt>
                    <dd className="shrink-0 text-muted-foreground">{keys}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}

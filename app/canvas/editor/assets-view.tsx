"use client"

// The Assets tab, as Figma's: the shadcn/ui components, each drawn live,
// grouped as atoms, molecules and organisms. Click one to add it (into the
// selected frame, or the middle of the view); drag one onto the canvas to
// drop it where you let go.

import { Search } from "lucide-react"
import * as React from "react"
import { createPortal } from "react-dom"

import { LIBRARY, type LibraryEntry, withDefaults } from "../library"
import { addComponent } from "./canvas-components"
import { editor } from "./editor-store"
import { entityOf } from "./entities"
import { trackPointer } from "./placed-store"
import type { CanvasShape } from "./shapes-store"
import { tools } from "./tools-store"

const GROUPS = ["Atoms", "Molecules", "Organisms"] as const

/** Where a click adds: the one frame selected, or nothing (the view's middle). */
export function selectedFrame() {
  const live = editor.live()
  const e = live.length === 1 ? entityOf(live[0]!) : null
  if (e?.store !== "shape") return undefined
  const s = e.rec as CanvasShape
  // Only frames take layers in; a group is just a bundle.
  return s.kind === "frame" ? { item: s.item, parent: s.id } : undefined
}

export function AssetsView() {
  const [query, setQuery] = React.useState("")
  const [ghost, setGhost] = React.useState<{
    x: number
    y: number
    name: string
  } | null>(null)
  const q = query.trim().toLowerCase()

  const ready = () => {
    if (!editor.enabled) editor.setEnabled(true)
    tools.setDesignTool("select")
  }

  const press = (entry: LibraryEntry, e: React.PointerEvent) => {
    if (e.button !== 0) return
    const from = { x: e.clientX, y: e.clientY }
    let dragging = false
    trackPointer(
      (ev) => {
        if (
          !dragging &&
          Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 4
        )
          return
        dragging = true
        setGhost({ x: ev.clientX, y: ev.clientY, name: entry.name })
      },
      (ev) => {
        setGhost(null)
        ready()
        if (!dragging)
          return void addComponent(entry.id, undefined, selectedFrame())
        // Let go over the canvas (not a panel): it lands there.
        const over = ev && document.elementFromPoint(ev.clientX, ev.clientY)
        if (
          ev &&
          over?.closest("[aria-roledescription=canvas]") &&
          !over.closest("[data-edit-ui], aside")
        )
          addComponent(entry.id, { clientX: ev.clientX, clientY: ev.clientY })
      }
    )
  }

  return (
    <>
      <label className="mx-2 mt-2 flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-border px-2 focus-within:ring-2 focus-within:ring-ring/50">
        <Search
          className="size-3.5 shrink-0 text-muted-foreground"
          aria-hidden
        />
        <input
          type="search"
          value={query}
          placeholder="Search components"
          aria-label="Search components"
          onChange={(e) => setQuery(e.target.value)}
          className="type-small min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
        />
      </label>
      <div className="flex flex-1 flex-col gap-4 overflow-auto px-2 py-3">
        {GROUPS.map((group) => {
          const entries = LIBRARY.filter(
            (e) => e.group === group && (!q || e.name.toLowerCase().includes(q))
          )
          if (!entries.length) return null
          return (
            <section key={group} className="flex flex-col gap-2">
              <h3 className="type-overline pl-1 text-muted-foreground">
                {group}
              </h3>
              {entries.map((entry) => (
                <div
                  key={entry.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Add ${entry.name}`}
                  onPointerDown={(e) => press(entry, e)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      ready()
                      addComponent(entry.id, undefined, selectedFrame())
                    }
                  }}
                  className="flex cursor-default flex-col gap-1.5 rounded-md border border-border p-2 text-left outline-none select-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <span
                    aria-hidden
                    inert
                    className="pointer-events-none flex h-14 items-center overflow-hidden"
                  >
                    <span className="origin-left scale-75">
                      {entry.render(withDefaults(entry, {}))}
                    </span>
                  </span>
                  <span className="type-label-sm">{entry.name}</span>
                </div>
              ))}
            </section>
          )
        })}
      </div>
      {ghost &&
        createPortal(
          <div
            aria-hidden
            className="type-label-sm pointer-events-none fixed z-[80] rounded-md bg-brand-solid px-2 py-1 text-brand-solid-foreground shadow-md"
            style={{ left: ghost.x + 8, top: ghost.y + 8 }}
          >
            {ghost.name}
          </div>,
          document.body
        )}
    </>
  )
}

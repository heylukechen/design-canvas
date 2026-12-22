"use client"

// The Assets tab, as Figma's: the shadcn/ui components, each drawn live,
// grouped as the app's own, atoms, molecules and organisms. Click one to add it (into the
// selected frame, or the middle of the view); drag one onto the canvas to
// drop it where you let go.

import * as React from "react"
import { createPortal } from "react-dom"

import { Card } from "@/components/ui/card"

import { Boundary } from "../boundary"
import { GROUPS, LIBRARY, type LibraryEntry, withDefaults } from "../library"
import { addComponent } from "./canvas-components"
import { editor } from "./editor-store"
import { entityOf } from "./entities"
import { trackPointer } from "./placed-store"
import type { CanvasShape } from "./shapes-store"
import { tools } from "./tools-store"
import { SearchField } from "./panel-fields"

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
      <SearchField
        className="mx-2 mt-2"
        value={query}
        placeholder="Search components"
        aria-label="Search components"
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="flex flex-1 flex-col gap-4 overflow-auto px-2 py-3">
        {GROUPS.map((group) => {
          const entries = LIBRARY.filter(
            (e) => e.group === group && (!q || e.name.toLowerCase().includes(q))
          )
          if (!entries.length) return null
          return (
            <section key={group} className="flex flex-col gap-2">
              <h3 className="text-xs font-medium pl-1 text-muted-foreground">
                {group}
              </h3>
              {entries.map((entry) => (
                <Card
                  size="sm"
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
                  className="shrink-0 cursor-default gap-1.5 px-3 outline-none select-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span
                    aria-hidden
                    inert
                    className="pointer-events-none flex h-14 items-center overflow-hidden"
                  >
                    <span className="origin-left scale-75">
                      <Boundary name={entry.name}>
                        {entry.render(withDefaults(entry, {}))}
                      </Boundary>
                    </span>
                  </span>
                  <span className="text-sm font-medium">{entry.name}</span>
                </Card>
              ))}
            </section>
          )
        })}
      </div>
      {ghost &&
        createPortal(
          <div
            aria-hidden
            className="text-sm font-medium pointer-events-none fixed z-[80] rounded-md bg-foreground px-2 py-1 text-background shadow-md"
            style={{ left: ghost.x + 8, top: ghost.y + 8 }}
          >
            {ghost.name}
          </div>,
          document.body
        )}
    </>
  )
}

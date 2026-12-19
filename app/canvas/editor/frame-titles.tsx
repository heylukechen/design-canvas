"use client"

// A frame's name above its top-left corner, as Figma shows it for frames
// that aren't inside another: press to select the frame, drag to move it
// (the way to grab a frame that's full of layers), double-click to rename.

import * as React from "react"

import { cn } from "@/lib/utils"

import { editor } from "./editor-store"
import { startMove } from "./move"
import { shapeName, shapes } from "./shapes-store"
import { inView, tools } from "./tools-store"
import { useFrameValue } from "./use-frame-value"

const elementOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-canvas-shape="${CSS.escape(id)}"]`)

type Title = {
  id: string
  name: string
  x: number
  y: number
  w: number
  section: boolean
}

export function FrameTitles() {
  React.useSyncExternalStore(shapes.subscribe, shapes.getVersion, () => 0)
  React.useSyncExternalStore(editor.subscribe, editor.getVersion, () => 0)
  React.useSyncExternalStore(tools.subscribe, tools.getVersion, () => 0)
  const [renaming, setRenaming] = React.useState<string | null>(null)
  const titles =
    useFrameValue<Title[]>(() =>
      shapes.list.flatMap((s) => {
        if (s.kind !== "frame" || s.parent || s.hidden) return []
        const el = elementOf(s.id)
        if (!el || !inView(el)) return []
        const r = el.getBoundingClientRect()
        const off =
          r.right < 0 ||
          r.bottom < 0 ||
          r.left > window.innerWidth ||
          r.top > window.innerHeight
        if (off || r.width < 24) return []
        return [
          {
            id: s.id,
            name: shapeName(s),
            x: r.left,
            y: r.top,
            w: r.width,
            section: !!s.section,
          },
        ]
      })
    ) ?? []
  if (tools.mode !== "design") return null
  // Other tools draw through the titles; only the Move tool grabs them.
  const grab = tools.designTool === "select" || tools.designTool === "scale"
  const selected = editor.live()

  const press = (id: string) => (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const el = elementOf(id)
    if (!el) return
    e.preventDefault()
    e.stopPropagation()
    if (e.shiftKey) return editor.select(el, true)
    const sel = editor.live()
    if (!sel.includes(el)) editor.select(el)
    startMove(sel.includes(el) ? sel : [el], e, {
      onClick: () => editor.select(el),
    })
  }
  const rename = (id: string, value: string) => {
    const name = value.trim().slice(0, 60)
    if (name && name !== shapes.get(id)?.name) shapes.update(id, { name }, true)
    setRenaming(null)
  }

  return (
    <div data-edit-ui className="pointer-events-none fixed inset-0 z-[44]">
      {titles.map((t) => {
        const isSel = selected.some(
          (el) => el.getAttribute("data-canvas-shape") === t.id
        )
        return renaming === t.id ? (
          <input
            key={t.id}
            autoFocus
            defaultValue={t.name}
            aria-label="Frame name"
            maxLength={60}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => rename(t.id, e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") rename(t.id, e.currentTarget.value)
              if (e.key === "Escape") setRenaming(null)
            }}
            className="type-small pointer-events-auto absolute h-5 rounded-sm bg-background px-1 text-foreground ring-1 ring-brand-from outline-none"
            style={{ left: t.x - 4, top: t.y - 22, width: Math.max(120, t.w) }}
          />
        ) : (
          <div
            key={t.id}
            className={cn(
              "absolute h-5 cursor-default truncate select-none",
              t.section ? "type-label-md" : "type-small",
              grab && "pointer-events-auto",
              isSel
                ? "text-brand-solid"
                : "text-muted-foreground hover:text-brand-solid"
            )}
            style={{ left: t.x, top: t.y - 20, maxWidth: t.w }}
            onPointerDown={press(t.id)}
            onDoubleClick={() => setRenaming(t.id)}
          >
            {t.name}
          </div>
        )
      })}
    </div>
  )
}

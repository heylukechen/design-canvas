"use client"

// Quick actions (⌘K or ⌘/), as Figma's: one search box for every command —
// tools, adding a component, swapping the selected one for another, arranging,
// tidying spacing, view toggles, pages. Only what applies to the selection
// shows. Enter runs the top match; ↑ ↓ choose; Esc closes. The same actions
// are on the toolbar, the menus and their shortcuts: this is the way to
// find one without remembering where it is.

import * as React from "react"

import { cn } from "@/lib/utils"

import { canvasView } from "../camera"
import { CANVAS_KEYS } from "../storage-keys"
import { LIBRARY } from "../library"
import { pages } from "../pages-store"
import {
  alignSelection,
  alignState,
  distributeSelection,
  tidySelection,
} from "./align"
import {
  arrangeState,
  deleteSelection,
  layerState,
  removeAutoLayout,
  restack,
  selectAllPlaced,
  toggleHidden,
  toggleLocked,
  ungroupSelection,
  wrapSelection,
} from "./arrange"
import { setOpacity } from "./apply-control"
import { selectedFrame } from "./assets-view"
import { addComponent, swapComponent } from "./canvas-components"
import { pickImage } from "./canvas-images"
import { duplicateSelection } from "./clipboard"
import { parseTyped, rank } from "./command-rank"
import { editor } from "./editor-store"
import { copyAsPng, exportTarget } from "./export-actions"
import { scaleSelectionBy } from "./scale"
import { shortcuts } from "./shortcuts"
import { toBox, union } from "./snap"
import {
  copyProperties,
  hasCopiedProperties,
  pasteProperties,
} from "./style-clipboard"
import { type DesignTool, tools } from "./tools-store"

export type QuickCommand = {
  id: string
  label: string
  group: string
  /** The shortcut, when it has one. */
  keys?: string
  /** Words that find it besides its name. */
  words?: string
  run: () => void
}

let open = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((fn) => fn())
export const quickActions = {
  open() {
    open = true
    emit()
  },
  close() {
    open = false
    emit()
  },
  toggle() {
    open = !open
    emit()
  },
}

const tool = (
  id: string,
  label: string,
  t: DesignTool,
  keys?: string,
  words?: string
): QuickCommand => ({
  id,
  label,
  group: "Tools",
  keys,
  words,
  run: () => tools.setDesignTool(t),
})

/** The selection's box in canvas units, or null with nothing selected. */
function selectionRect() {
  const els = editor.live()
  if (!els.length) return null
  const b = union(els.map((el) => toBox(el.getBoundingClientRect())))
  return { x: b.l, y: b.t, w: b.r - b.l, h: b.b - b.t }
}

const MAX_LAYERS = 200

/** The name a layer goes by in a search: its layer name, or the start of its words. */
function layerName(el: HTMLElement) {
  if (el.hasAttribute("data-canvas-text"))
    return `“${(el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40)}”`
  return el.getAttribute("data-layer") || "Layer"
}

/**
 * "Go to …" for the layers on this page: select it and bring it into view.
 * Sections are always listed; the rest only when there's a search, since
 * there can be hundreds.
 */
export function layerCommands(all: boolean): QuickCommand[] {
  const out: QuickCommand[] = []
  const els = document.querySelectorAll<HTMLElement>(
    "[data-canvas-shape], [data-canvas-text], [data-canvas-image], [data-canvas-component], [data-canvas-import]"
  )
  let n = 0
  for (const el of els) {
    const section = el.hasAttribute("data-section")
    if (!section && !all) continue
    if (el.closest("[data-canvas-hidden]") || n++ >= MAX_LAYERS) continue
    const name = layerName(el)
    out.push({
      id: `go-${n}`,
      label: `Go to ${section ? "section " : ""}${name}`,
      group: section ? "Sections" : "Layers",
      words: "find select jump layer",
      run: () => {
        if (!editor.enabled) editor.setEnabled(true)
        editor.select(el)
        const b = toBox(el.getBoundingClientRect())
        canvasView()?.fitRect({ x: b.l, y: b.t, w: b.r - b.l, h: b.b - b.t })
      },
    })
  }
  return out
}

const RECENT_MAX = 6
function readRecent(): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(CANVAS_KEYS.quick) ?? "[]")
    return Array.isArray(v)
      ? v
          .filter((x): x is string => typeof x === "string" && x.length <= 80)
          .slice(0, RECENT_MAX)
      : []
  } catch {
    return []
  }
}
/** Remember a command the viewer ran, newest first (a per-viewer convenience). */
function remember(id: string) {
  if (id.startsWith("go-") || id === "typed") return
  const next = [id, ...readRecent().filter((x) => x !== id)].slice(
    0,
    RECENT_MAX
  )
  try {
    window.localStorage.setItem(CANVAS_KEYS.quick, JSON.stringify(next))
  } catch {
    // Storage unavailable: the list just won't be kept.
  }
}

/** Every command that applies right now. */
export function buildCommands(): QuickCommand[] {
  const arrange = arrangeState()
  const layer = layerState()
  const align = alignState()
  const live = editor.live()
  const lone = live.length === 1 ? live[0] : null
  const componentId = lone?.getAttribute("data-canvas-component") ?? null
  const kind = lone?.getAttribute("data-layer")
  const out: QuickCommand[] = [
    tool("tool-move", "Move", "select", "V", "select pointer"),
    tool("tool-hand", "Hand", "hand", "H", "pan"),
    tool("tool-frame", "Frame", "frame", "F", "draw container"),
    tool("tool-section", "Section", "section", "⇧S", "draw area organise"),
    tool("tool-rect", "Rectangle", "rect", "R", "draw shape square box"),
    tool("tool-ellipse", "Ellipse", "ellipse", "O", "draw shape circle"),
    tool("tool-line", "Line", "line", "L", "draw shape"),
    tool("tool-text", "Text", "text", "T", "type words"),
    tool("tool-scale", "Scale", "scale", "K", "resize proportion"),
    {
      id: "tool-image",
      label: "Image",
      group: "Tools",
      keys: "I",
      words: "picture photo upload",
      run: pickImage,
    },
    {
      id: "assets",
      label: "Open Assets",
      group: "Panels",
      keys: "⇧I",
      words: "components library design system",
      run: () => tools.setLeftPanel("assets"),
    },
    {
      id: "layers",
      label: "Open Layers",
      group: "Panels",
      words: "tree list",
      run: () => tools.setLeftPanel("layers"),
    },
  ]

  // Adding a component, and swapping the selected one.
  for (const e of LIBRARY)
    out.push({
      id: `add-${e.id}`,
      label: `Add ${e.name}`,
      group: "Components",
      words: `insert place component ${e.group}`,
      run: () => {
        if (!editor.enabled) editor.setEnabled(true)
        tools.setDesignTool("select")
        addComponent(e.id, undefined, selectedFrame())
      },
    })
  if (componentId)
    for (const e of LIBRARY)
      if (e.name !== kind)
        out.push({
          id: `swap-${e.id}`,
          label: `Swap with ${e.name}`,
          group: "Swap component",
          words: "change replace instead component",
          run: () => void swapComponent(componentId, e.id),
        })

  const sel = (c: QuickCommand, ok: boolean) => ok && out.push(c)
  sel(
    {
      id: "duplicate",
      label: "Duplicate",
      group: "Edit",
      keys: "⌘D",
      run: () => void duplicateSelection(),
    },
    arrange.canDelete
  )
  sel(
    {
      id: "delete",
      label: "Delete",
      group: "Edit",
      keys: "⌫",
      words: "remove",
      run: deleteSelection,
    },
    arrange.canDelete
  )
  sel(
    {
      id: "copy-props",
      label: "Copy properties",
      group: "Edit",
      keys: "⌥⌘C",
      words: "style look",
      run: copyProperties,
    },
    arrange.canDelete
  )
  sel(
    {
      id: "paste-props",
      label: "Paste properties",
      group: "Edit",
      keys: "⌥⌘V",
      words: "style look",
      run: pasteProperties,
    },
    arrange.canDelete && hasCopiedProperties()
  )
  sel(
    {
      id: "copy-png",
      label: "Copy as PNG",
      group: "Edit",
      keys: "⇧⌘C",
      words: "image export",
      run: () => {
        const el = exportTarget()
        if (el) void copyAsPng(el)
      },
    },
    live.length === 1
  )
  out.push({
    id: "select-all",
    label: "Select all",
    group: "Edit",
    keys: "⌘A",
    run: selectAllPlaced,
  })

  sel(
    {
      id: "group",
      label: "Group selection",
      group: "Arrange",
      keys: "⌘G",
      run: () => wrapSelection("group"),
    },
    arrange.canWrap
  )
  sel(
    {
      id: "frame-sel",
      label: "Frame selection",
      group: "Arrange",
      keys: "⌥⌘G",
      words: "wrap container",
      run: () => wrapSelection("frame"),
    },
    arrange.canWrap
  )
  sel(
    {
      id: "section-sel",
      label: "Section selection",
      group: "Arrange",
      words: "wrap area organise",
      run: () => wrapSelection("section"),
    },
    arrange.canWrap
  )
  sel(
    {
      id: "auto",
      label: "Add auto layout",
      group: "Arrange",
      keys: "⇧A",
      words: "stack flex row column",
      run: () => wrapSelection("auto"),
    },
    arrange.canWrap
  )
  sel(
    {
      id: "auto-off",
      label: "Remove auto layout",
      group: "Arrange",
      keys: "⇧⌥A",
      run: removeAutoLayout,
    },
    arrange.hasAuto
  )
  sel(
    {
      id: "ungroup",
      label: "Ungroup",
      group: "Arrange",
      keys: "⇧⌘G",
      run: ungroupSelection,
    },
    arrange.canUngroup
  )
  sel(
    {
      id: "front",
      label: "Bring to front",
      group: "Arrange",
      keys: "]",
      words: "stack order",
      run: () => restack("front"),
    },
    arrange.canWrap
  )
  sel(
    {
      id: "back",
      label: "Send to back",
      group: "Arrange",
      keys: "[",
      words: "stack order",
      run: () => restack("back"),
    },
    arrange.canWrap
  )
  sel(
    {
      id: "lock",
      label: layer.locked ? "Unlock" : "Lock",
      group: "Arrange",
      keys: "⇧⌘L",
      run: () => toggleLocked(),
    },
    layer.can
  )
  sel(
    {
      id: "hide",
      label: layer.hidden ? "Show" : "Hide",
      group: "Arrange",
      keys: "⇧⌘H",
      words: "visible",
      run: () => toggleHidden(),
    },
    layer.can
  )

  const al = (
    id: string,
    label: string,
    how: Parameters<typeof alignSelection>[0],
    keys: string
  ) =>
    sel(
      {
        id,
        label,
        group: "Align",
        keys,
        words: "line up",
        run: () => void alignSelection(how),
      },
      align.align
    )
  al("al-left", "Align left", "left", "⌥A")
  al("al-hc", "Align horizontal centres", "hcenter", "⌥H")
  al("al-right", "Align right", "right", "⌥D")
  al("al-top", "Align top", "top", "⌥W")
  al("al-vc", "Align vertical centres", "vcenter", "⌥V")
  al("al-bottom", "Align bottom", "bottom", "⌥S")
  sel(
    {
      id: "dist-x",
      label: "Distribute horizontal spacing",
      group: "Align",
      keys: "⌃⌥H",
      words: "even gaps",
      run: () => void distributeSelection("x"),
    },
    align.distribute
  )
  sel(
    {
      id: "dist-y",
      label: "Distribute vertical spacing",
      group: "Align",
      keys: "⌃⌥V",
      words: "even gaps",
      run: () => void distributeSelection("y"),
    },
    align.distribute
  )
  sel(
    {
      id: "tidy",
      label: "Tidy up spacing",
      group: "Align",
      words: "even gaps smart spacing row column",
      run: () => void tidySelection(),
    },
    align.tidy
  )

  for (const [pct, f] of [
    [50, 0.5],
    [150, 1.5],
    [200, 2],
  ] as const)
    sel(
      {
        id: `scale-${pct}`,
        label: `Scale selection by ${pct}%`,
        group: "Scale",
        words: "resize proportion bigger smaller",
        run: () => void scaleSelectionBy(f),
      },
      arrange.canDelete
    )

  const view = canvasView()
  out.push(
    {
      id: "fit",
      label: "Zoom to fit",
      group: "View",
      keys: "⇧1",
      words: "all",
      run: () => view?.fitAll(),
    },
    {
      id: "fit-sel",
      label: "Zoom to selection",
      group: "View",
      keys: "⇧2",
      run: () => {
        const r = selectionRect()
        if (r) view?.fitRect(r)
      },
    },
    {
      id: "zoom-100",
      label: "Zoom to 100%",
      group: "View",
      keys: "⇧0",
      run: () => view?.zoomTo(1),
    },
    {
      id: "rulers",
      label: tools.rulers ? "Hide rulers and guides" : "Show rulers and guides",
      group: "View",
      keys: "⇧R",
      run: tools.toggleRulers,
    },
    {
      id: "grids",
      label: tools.grids ? "Hide layout grids" : "Show layout grids",
      group: "View",
      keys: "⇧G",
      run: tools.toggleGrids,
    },
    {
      id: "xray",
      label: tools.xray ? "Turn X-ray off" : "Turn X-ray on",
      group: "View",
      keys: "X",
      words: "outlines",
      run: tools.toggleXray,
    },
    ...(
      [
        ["lift", "Dragging a card's element lifts out a copy", "copy carry"],
        ["notice", "Dragging a card's element explains why it can't move", ""],
        ["hint", "Dragging a card's element points to the card's handle", ""],
      ] as const
    )
      .filter(([v]) => v !== tools.cardDrag)
      .map(([v, label, words]) => ({
        id: `card-drag-${v}`,
        label,
        group: "View",
        words: `drag card code element ${words}`,
        run: () => tools.setCardDrag(v),
      })),
    {
      id: "preview",
      label: editor.enabled ? "Preview the cards" : "Back to editing",
      group: "View",
      keys: "E",
      words: "play interact",
      run: () => editor.setEnabled(!editor.enabled),
    },
    {
      id: "shortcuts",
      label: "Keyboard shortcuts",
      group: "Help",
      keys: "?",
      run: shortcuts.open,
    }
  )
  out.push(...layerCommands(false))
  const current = pages.current
  for (const p of pages.list)
    if (p.id !== current?.id)
      out.push({
        id: `page-${p.id}`,
        label: `Go to page: ${p.name}`,
        group: "Pages",
        words: "switch",
        run: () => pages.switchTo(p.id),
      })
  return out
}

export function QuickActions() {
  const isOpen = React.useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => open,
    () => false
  )
  if (!isOpen) return null
  return <Palette />
}

function Palette() {
  const [query, setQuery] = React.useState("")
  const [active, setActive] = React.useState(0)
  const list = React.useRef<HTMLDivElement>(null)
  // What applies is read once, as it opens: the selection can't change under it.
  const [commands] = React.useState(buildCommands)
  const [recent] = React.useState(readRecent)
  const typed = parseTyped(query)
  const hasSelection = editor.live().length > 0
  // What's written out ("150%", "opacity 40") comes first; with no search,
  // the commands run last come before the rest.
  const extra: QuickCommand[] =
    typed && hasSelection
      ? [
          typed.kind === "scale"
            ? {
                id: "typed",
                label: `Scale selection by ${Math.round(typed.factor * 1000) / 10}%`,
                group: "Scale",
                run: () => void scaleSelectionBy(typed.factor),
              }
            : {
                id: "typed",
                label: `Set opacity to ${Math.round(typed.value * 100)}%`,
                group: "Opacity",
                run: () => setOpacity(typed.value),
              },
        ]
      : []
  const q = query.trim()
  const pool = q
    ? [
        ...commands.filter((c) => !c.id.startsWith("go-")),
        ...layerCommands(true),
      ]
    : commands
  const base = q
    ? rank(pool, query)
    : [
        ...recent
          .flatMap((id) => commands.filter((c) => c.id === id))
          .map((c) => ({ ...c, keys: c.keys ?? "Recent" })),
        ...commands.filter((c) => !recent.includes(c.id)),
      ]
  // A typed command isn't listed twice when the list has the same one.
  const shown = [
    ...extra,
    ...base.filter((c) => !extra.some((x) => x.label === c.label)),
  ].slice(0, 120)
  const at = Math.min(active, Math.max(0, shown.length - 1))

  React.useEffect(() => {
    list.current
      ?.querySelector<HTMLElement>("[aria-selected=true]")
      ?.scrollIntoView({ block: "nearest" })
  }, [at, query])

  const run = (c: QuickCommand | undefined) => {
    if (!c) return
    quickActions.close()
    remember(c.id)
    // After the palette is gone, so the command sees the page as it was.
    setTimeout(c.run, 0)
  }

  return (
    <div
      data-edit-ui
      className="fixed inset-0 z-[90]"
      onPointerDown={quickActions.close}
    >
      <div
        role="dialog"
        aria-label="Quick actions"
        onPointerDown={(e) => e.stopPropagation()}
        className="mx-auto mt-[14vh] flex max-h-[min(30rem,70vh)] w-[min(36rem,92vw)] flex-col overflow-hidden rounded-xl border border-border bg-background shadow-xl"
      >
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="quick-actions-list"
          aria-activedescendant={shown[at] ? `qa-${shown[at].id}` : undefined}
          aria-label="Search actions"
          placeholder="Search tools, components and actions"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={(e) => {
            const mod = e.metaKey || e.ctrlKey
            if (
              e.key === "Escape" ||
              (mod && (e.code === "KeyK" || e.code === "Slash"))
            ) {
              e.preventDefault()
              quickActions.close()
            } else if (e.key === "ArrowDown") {
              e.preventDefault()
              setActive((at + 1) % Math.max(1, shown.length))
            } else if (e.key === "ArrowUp") {
              e.preventDefault()
              setActive((at - 1 + shown.length) % Math.max(1, shown.length))
            } else if (e.key === "Enter") {
              e.preventDefault()
              run(shown[at])
            }
          }}
          className="type-body h-12 shrink-0 border-b border-border bg-transparent px-4 outline-none placeholder:text-muted-foreground"
        />
        <div
          ref={list}
          id="quick-actions-list"
          role="listbox"
          aria-label="Actions"
          className="flex-1 overflow-auto p-1.5"
        >
          {shown.length === 0 && (
            <p className="type-small px-3 py-6 text-center text-muted-foreground">
              Nothing matches “{query}”.
            </p>
          )}
          {shown.map((c, i) => (
            <div
              key={c.id}
              id={`qa-${c.id}`}
              role="option"
              aria-selected={i === at}
              onPointerMove={() => setActive(i)}
              onClick={() => run(c)}
              className={cn(
                "type-body-compact flex cursor-default items-center gap-3 rounded-md px-3 py-2",
                i === at && "bg-muted"
              )}
            >
              <span className="flex-1 truncate">{c.label}</span>
              <span className="type-small shrink-0 text-muted-foreground">
                {c.keys ?? c.group}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

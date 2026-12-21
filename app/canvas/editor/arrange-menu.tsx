"use client"

import * as React from "react"
import { createPortal } from "react-dom"

import { cn } from "@/lib/utils"

import { tidySelection } from "./align"
import {
  arrangeState,
  deleteSelection,
  layerState,
  removeAutoLayout,
  restack,
  toggleHidden,
  toggleLocked,
  ungroupSelection,
  wrapSelection,
} from "./arrange"
import { hasCopy, pasteAt } from "./clipboard"
import { editor } from "./editor-store"
import { copyAsPng, exportTarget } from "./export-actions"
import {
  copyProperties,
  hasCopiedProperties,
  pasteProperties,
} from "./style-clipboard"

/**
 * Figma's right-click menu for the selection, on the canvas and in Layers:
 * group, frame, auto layout, ungroup, stacking and delete, each with its
 * shortcut. Items that don't apply stay visible, dimmed, with the reason
 * underneath — as Figma keeps its menu the same shape.
 */

let at: { x: number; y: number } | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((fn) => fn())
export const arrangeMenu = {
  open(x: number, y: number) {
    at = { x, y }
    emit()
  },
  close() {
    at = null
    emit()
  },
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
  get: () => at,
}

type Item =
  | {
      label: string
      keys: string
      run: () => void
      enabled: boolean
      danger?: boolean
    }
  | "separator"

/** Room the menu keeps from the window's edges, in px. */
const MARGIN = 8

export function ArrangeMenu() {
  const pos = React.useSyncExternalStore(
    arrangeMenu.subscribe,
    arrangeMenu.get,
    () => null
  )
  React.useSyncExternalStore(editor.subscribe, editor.getVersion, () => 0)
  const menu = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!pos) return
    const away = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) arrangeMenu.close()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation()
        arrangeMenu.close()
      }
    }
    window.addEventListener("pointerdown", away, { capture: true })
    window.addEventListener("keydown", key, { capture: true })
    window.addEventListener("wheel", arrangeMenu.close, { passive: true })
    menu.current
      ?.querySelector<HTMLElement>("[role=menuitem]:not([aria-disabled=true])")
      ?.focus()
    return () => {
      window.removeEventListener("pointerdown", away, { capture: true })
      window.removeEventListener("keydown", key, { capture: true })
      window.removeEventListener("wheel", arrangeMenu.close)
    }
  }, [pos])

  // Measured once it's drawn: below and right of the pointer where it fits,
  // otherwise above or to the left of it (as a native menu flips), and always
  // inside the window. Set before the first paint, so it never jumps.
  React.useLayoutEffect(() => {
    const el = menu.current
    if (!pos || !el) return
    const { width, height } = el.getBoundingClientRect()
    const fit = (at: number, size: number, room: number) => {
      const p = at + size + MARGIN > room ? at - size : at
      return Math.max(MARGIN, Math.min(p, room - size - MARGIN))
    }
    el.style.left = `${fit(pos.x, width, window.innerWidth)}px`
    el.style.top = `${fit(pos.y, height, window.innerHeight)}px`
  }, [pos])

  if (!pos) return null
  const s = arrangeState()
  const layer = layerState()
  const items: Item[] = [
    {
      label: "Paste here",
      keys: "",
      run: () => void pasteAt(pos.x, pos.y),
      enabled: hasCopy(),
    },
    {
      label: "Copy as PNG",
      keys: "⇧⌘C",
      run: () => {
        const el = exportTarget()
        if (el) void copyAsPng(el)
      },
      enabled: editor.live().length === 1,
    },
    {
      label: "Copy properties",
      keys: "⌥⌘C",
      run: copyProperties,
      enabled: s.canDelete,
    },
    {
      label: "Paste properties",
      keys: "⌥⌘V",
      run: pasteProperties,
      enabled: s.canDelete && hasCopiedProperties(),
    },
    "separator",
    {
      label: "Group selection",
      keys: "⌘G",
      run: () => wrapSelection("group"),
      enabled: s.canWrap,
    },
    {
      label: "Frame selection",
      keys: "⌥⌘G",
      run: () => wrapSelection("frame"),
      enabled: s.canWrap,
    },
    {
      label: "Section selection",
      keys: "",
      run: () => wrapSelection("section"),
      enabled: s.canWrap,
    },
    {
      label: "Tidy up spacing",
      keys: "",
      run: () => void tidySelection(),
      enabled: s.canWrap && editor.live().length > 1,
    },
    {
      label: "Add auto layout",
      keys: "⇧A",
      run: () => wrapSelection("auto"),
      enabled: s.canWrap,
    },
    ...(s.hasAuto
      ? [
          {
            label: "Remove auto layout",
            keys: "⇧⌥A",
            run: removeAutoLayout,
            enabled: true,
          },
        ]
      : []),
    {
      label: "Ungroup",
      keys: "⇧⌘G",
      run: ungroupSelection,
      enabled: s.canUngroup,
    },
    "separator",
    {
      label: "Bring to front",
      keys: "]",
      run: () => restack("front"),
      enabled: s.canWrap,
    },
    {
      label: "Send to back",
      keys: "[",
      run: () => restack("back"),
      enabled: s.canWrap,
    },
    "separator",
    {
      label: layer.locked ? "Unlock" : "Lock",
      keys: "⇧⌘L",
      run: () => toggleLocked(),
      enabled: layer.can,
    },
    {
      label: layer.hidden ? "Show" : "Hide",
      keys: "⇧⌘H",
      run: () => toggleHidden(),
      enabled: layer.can,
    },
    "separator",
    {
      label: "Delete",
      keys: "⌫",
      run: deleteSelection,
      enabled: s.canDelete,
      danger: true,
    },
  ]
  return createPortal(
    <div
      ref={menu}
      role="menu"
      aria-label="Arrange"
      className="fixed z-[70] max-h-[calc(100vh-16px)] w-60 overflow-y-auto rounded-lg border border-border bg-card p-1 text-foreground shadow-lg"
      style={{ left: pos.x, top: pos.y }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item, i) =>
        item === "separator" ? (
          <div key={i} role="separator" className="my-1 h-px bg-border" />
        ) : (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            aria-disabled={!item.enabled}
            onClick={() => {
              if (!item.enabled) return
              arrangeMenu.close()
              item.run()
            }}
            className={cn(
              "type-body-compact flex w-full items-center justify-between rounded-sm px-2 py-1.5 text-left outline-none focus-visible:bg-muted",
              item.enabled
                ? "hover:bg-muted"
                : "cursor-default text-muted-foreground opacity-60",
              item.danger && item.enabled && "text-destructive"
            )}
          >
            {item.label}
            <span className="type-small text-muted-foreground">
              {item.keys}
            </span>
          </button>
        )
      )}
      {s.reason && (
        <p className="type-small border-t border-border px-2 pt-2 pb-1 text-muted-foreground">
          {s.reason}
        </p>
      )}
    </div>,
    document.body
  )
}

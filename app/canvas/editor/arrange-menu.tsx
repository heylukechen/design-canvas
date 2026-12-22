"use client"

import * as React from "react"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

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
    return () => {
      window.removeEventListener("pointerdown", away, { capture: true })
      window.removeEventListener("keydown", key, { capture: true })
      window.removeEventListener("wheel", arrangeMenu.close)
    }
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
  return (
    <DropdownMenu
      key={`${pos.x},${pos.y}`}
      open
      modal={false}
      onOpenChange={(o) => !o && arrangeMenu.close()}
    >
      {/* Where the pointer was; the menu flips and stays in the window. */}
      <DropdownMenuTrigger asChild>
        <span
          aria-hidden
          className="pointer-events-none fixed size-0"
          style={{ left: pos.x, top: pos.y }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        ref={menu}
        aria-label="Arrange"
        side="right"
        align="start"
        // Off the pointer, so letting go of the button picks nothing.
        sideOffset={2}
        collisionPadding={8}
        className="w-60"
        onContextMenu={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {items.map((item, i) =>
          item === "separator" ? (
            <DropdownMenuSeparator key={i} />
          ) : (
            <DropdownMenuItem
              key={item.label}
              disabled={!item.enabled}
              variant={item.danger ? "destructive" : "default"}
              onSelect={() => {
                arrangeMenu.close()
                item.run()
              }}
            >
              {item.label}
              {item.keys && (
                <DropdownMenuShortcut>{item.keys}</DropdownMenuShortcut>
              )}
            </DropdownMenuItem>
          )
        )}
        {s.reason && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="font-normal">
              {s.reason}
            </DropdownMenuLabel>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

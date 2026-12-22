"use client"

// The camera bar, bottom left: zoom out / level / in, Fit all, Reset view,
// and the theme (hidden while the editor is on — its View menu has it).

import {
  Maximize,
  Minus,
  Monitor,
  Moon,
  Plus,
  RotateCcw,
  Sun,
} from "lucide-react"
import { useTheme } from "next-themes"
import * as React from "react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Separator } from "@/components/ui/separator"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

import { selectionRect } from "./camera"

const noopSubscribe = () => () => {}

/**
 * With the editor on, a narrow window keeps only the zoom level (its menu
 * has the rest), so the editor's tool bar fits beside the bar.
 */
const NARROW_HIDDEN = "max-[800px]:[html[data-canvas-editor]_&]:hidden"

export function CanvasControls({
  zoomLabelRef,
  onZoomIn,
  onZoomOut,
  onFit,
  onReset,
  onZoomTo,
  onZoomSelection,
}: {
  zoomLabelRef: React.RefObject<HTMLSpanElement | null>
  onZoomIn: () => void
  onZoomOut: () => void
  onFit: () => void
  onReset: () => void
  onZoomTo: (z: number) => void
  onZoomSelection: () => void
}) {
  // Zoom to selection is offered only while something is selected.
  const [hasSelection, setHasSelection] = React.useState(false)
  const { theme, setTheme } = useTheme()
  // next-themes only knows the stored theme on the client.
  const isClient = React.useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  )
  // Bottom left: the bottom centre holds the editor's tool bar, as in Figma,
  // and the top edge its rulers. Past the dev build's badge in the corner.
  return (
    <div
      // Not canvas to the editor: a press here selects and draws nothing.
      data-edit-ui
      data-zoom-bar
      className="absolute bottom-3 left-16 flex max-w-[calc(100%-5rem)] flex-wrap items-center gap-1 rounded-lg border border-border bg-background p-1"
    >
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Zoom out"
        className={NARROW_HIDDEN}
        onClick={onZoomOut}
      >
        <Minus />
      </Button>
      {/* The zoom level opens Figma's zoom menu. */}
      <DropdownMenu
        onOpenChange={(open) => open && setHasSelection(!!selectionRect())}
      >
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Zoom options"
            title="Zoom options"
            className="px-1"
          >
            <span
              ref={zoomLabelRef}
              aria-live="off"
              className="text-sm font-medium block w-11 text-center text-muted-foreground tabular-nums"
            >
              100%
            </span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" className="min-w-52">
          <DropdownMenuItem onSelect={onZoomIn}>
            Zoom in
            <DropdownMenuShortcut>+</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onZoomOut}>
            Zoom out
            <DropdownMenuShortcut>−</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onFit}>
            Zoom to fit
            <DropdownMenuShortcut>⇧1</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!hasSelection} onSelect={onZoomSelection}>
            Zoom to selection
            <DropdownMenuShortcut>⇧2</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {[0.5, 1, 2].map((z) => (
            <DropdownMenuItem key={z} onSelect={() => onZoomTo(z)}>
              Zoom to {z * 100}%
              {z === 1 && <DropdownMenuShortcut>⇧0</DropdownMenuShortcut>}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Zoom in"
        className={NARROW_HIDDEN}
        onClick={onZoomIn}
      >
        <Plus />
      </Button>
      {/* Icons only: the bar shares the bottom edge with the tool bar. */}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Fit all"
        className={NARROW_HIDDEN}
        title="Fit all"
        onClick={onFit}
      >
        <Maximize />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Reset view"
        className={NARROW_HIDDEN}
        title="Reset view"
        onClick={onReset}
      >
        <RotateCcw />
      </Button>
      {/* With the editor on, the theme is in its View menu instead, so this
          bar stays short beside the tool bar. */}
      <Separator
        orientation="vertical"
        className="mx-1 h-5 data-vertical:self-center [html[data-canvas-editor]_&]:hidden"
      />
      <ToggleGroup
        type="single"
        size="sm"
        aria-label="Theme"
        value={isClient ? (theme ?? "") : ""}
        onValueChange={(t) => t && setTheme(t)}
        className="gap-0.5 [html[data-canvas-editor]_&]:hidden"
      >
        {(["light", "dark", "system"] as const).map((t) => {
          const name = `${t.charAt(0).toUpperCase()}${t.slice(1)} theme`
          return (
            <ToggleGroupItem key={t} value={t} aria-label={name} title={name}>
              {t === "light" ? <Sun /> : t === "dark" ? <Moon /> : <Monitor />}
            </ToggleGroupItem>
          )
        })}
      </ToggleGroup>
    </div>
  )
}

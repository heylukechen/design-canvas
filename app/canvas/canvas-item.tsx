"use client"

// One card on the canvas: its frame at its intended size, the name above it
// (click to copy, drag to move the card — as a frame's name in Figma) and
// the move handle beside the name. The preview renders
// once; moving, copying or zooming never re-renders it.

import { GripVertical, X } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

import type { CanvasItem } from "./registry"
import { removeCard } from "./use-canvas-items"

/** Stable, ref-backed API the items call into; never changes identity. */
export type Controller = {
  register: (id: string, el: HTMLElement | null) => void
  startItemDrag: (id: string, e: React.PointerEvent) => void
  moveItemBy: (id: string, dx: number, dy: number) => void
}

export const MOVE_HINT_ID = "canvas-move-hint"
const MOVE_STEP = 10

export const CanvasItemView = React.memo(function CanvasItemView({
  item,
  controller,
}: {
  item: CanvasItem
  controller: Controller
}) {
  const ref = React.useCallback(
    (el: HTMLDivElement | null) => controller.register(item.id, el),
    [controller, item.id]
  )
  // The preview renders once; moving, copying or zooming never rerenders it.
  const preview = React.useMemo(() => item.render(), [item])

  const onHandleKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? MOVE_STEP * 5 : MOVE_STEP
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }
    const d = delta[e.key]
    if (!d) return
    e.preventDefault()
    controller.moveItemBy(item.id, d[0], d[1])
  }

  return (
    <div
      ref={ref}
      data-canvas-item={item.id}
      className="group/card absolute top-0 left-0 w-max"
    >
      <div className="mb-2 flex h-7 items-center gap-1">
        <button
          type="button"
          data-canvas-handle
          aria-label={`Move ${item.name}`}
          aria-describedby={MOVE_HINT_ID}
          onPointerDown={(e) => controller.startItemDrag(item.id, e)}
          onKeyDown={onHandleKeyDown}
          className="flex size-7 shrink-0 cursor-default touch-none items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <GripVertical className="size-4" aria-hidden />
        </button>
        <CopyName
          name={item.name}
          onPointerDown={(e) => controller.startItemDrag(item.id, e)}
        />
        {/* Shown when the card is pointed at or the button has focus; always
            where there is no pointer to hover with. */}
        <button
          type="button"
          aria-label={`Remove ${item.name} from this page`}
          title="Remove from this page. View → Code cards on this page brings it back."
          onClick={() => removeCard(item.id)}
          className="flex size-7 shrink-0 cursor-default items-center justify-center rounded-md text-muted-foreground opacity-0 outline-none group-hover/card:opacity-100 hover:bg-background hover:text-foreground focus-visible:opacity-100 focus-visible:ring-3 focus-visible:ring-ring/50 [@media(hover:none)]:opacity-100"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <div
        className="outline-1 outline-offset-4 outline-border/70 outline-dashed"
        style={{
          width: item.width,
          height: item.height === "auto" ? undefined : item.height,
        }}
      >
        {preview}
      </div>
    </div>
  )
})

function CopyName({
  name,
  onPointerDown,
}: {
  name: string
  /** A drag from the name moves the card; a click still copies. */
  onPointerDown: (e: React.PointerEvent) => void
}) {
  const [state, setState] = React.useState<"idle" | "copied" | "failed">("idle")
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  )
  React.useEffect(() => () => clearTimeout(timer.current), [])

  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText)
        throw new Error("Clipboard unavailable")
      await navigator.clipboard.writeText(name)
      setState("copied")
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setState("idle"), 1500)
    } catch {
      setState("failed")
    }
  }

  if (state === "failed") {
    return (
      <span className="flex items-center gap-2">
        <input
          readOnly
          autoFocus
          value={name}
          aria-label="Name to copy"
          size={name.length}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => setState("idle")}
          onKeyDown={(e) => e.key === "Escape" && setState("idle")}
          className="type-label-sm rounded-sm bg-background px-1 text-foreground ring-1 ring-border outline-none"
        />
        <span className="type-small text-muted-foreground">
          Copy with Ctrl/⌘ + C
        </span>
      </span>
    )
  }

  return (
    <span className="group/name flex items-center gap-2">
      <button
        type="button"
        onClick={copy}
        onPointerDown={onPointerDown}
        className="type-label-sm touch-none rounded-sm px-1 text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {name}
      </button>
      <span
        role="status"
        className={cn(
          "type-small text-muted-foreground transition-opacity",
          state === "copied"
            ? "opacity-100"
            : "opacity-0 group-hover/name:opacity-100 group-has-[:focus-visible]/name:opacity-100"
        )}
      >
        {state === "copied" ? (
          "Copied"
        ) : (
          <span aria-hidden>Click to copy · drag to move</span>
        )}
      </span>
    </span>
  )
}

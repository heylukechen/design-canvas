"use client"

// One card on the canvas: its frame at its intended size, the name above it
// (click to copy, drag to move the card — as a frame's name in Figma) and
// the move handle beside the name. The preview renders
// once; moving, copying or zooming never re-renders it.

import { GripVertical, X } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import { Boundary, UNTAGGED } from "./boundary"
import type { Card } from "./cards"
import { removeCard } from "./use-canvas-items"

/** Stable, ref-backed API the items call into; never changes identity. */
export type Controller = {
  register: (id: string, el: HTMLElement | null) => void
  startItemDrag: (id: string, e: React.PointerEvent) => void
  moveItemBy: (id: string, dx: number, dy: number) => void
}

export const MOVE_HINT_ID = "canvas-move-hint"
const MOVE_STEP = 10
const noChange = () => () => {}

export const CanvasItemView = React.memo(function CanvasItemView({
  item,
  controller,
}: {
  item: Card
  controller: Controller
}) {
  const ref = React.useCallback(
    (el: HTMLDivElement | null) => controller.register(item.id, el),
    [controller, item.id]
  )
  // The preview renders once; moving, copying or zooming never rerenders it.
  const preview = React.useMemo(() => item.render(), [item])

  // In the browser only: a card may need something the server lacks, and one
  // that throws there would take the page with it.
  const mounted = React.useSyncExternalStore(
    noChange,
    () => true,
    () => false
  )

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
        <Button
          {...UNTAGGED}
          variant="ghost"
          size="icon-sm"
          data-canvas-handle
          aria-label={`Move ${item.name}`}
          aria-describedby={MOVE_HINT_ID}
          onPointerDown={(e) => controller.startItemDrag(item.id, e)}
          onKeyDown={onHandleKeyDown}
          className="cursor-default touch-none text-muted-foreground"
        >
          <GripVertical aria-hidden />
        </Button>
        <CopyName
          name={item.name}
          onPointerDown={(e) => controller.startItemDrag(item.id, e)}
        />
        {/* Shown when the card is pointed at or the button has focus; always
            where there is no pointer to hover with. */}
        <Button
          {...UNTAGGED}
          variant="ghost"
          size="icon-sm"
          aria-label={`Remove ${item.name} from this page`}
          title="Remove from this page. View → Code cards on this page brings it back."
          onClick={() => removeCard(item.id)}
          className="cursor-default text-muted-foreground opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <X aria-hidden />
        </Button>
      </div>
      <div
        className="outline-1 outline-offset-4 outline-border/70 outline-dashed"
        style={{
          width: item.width,
          height: item.height === "auto" ? undefined : item.height,
        }}
      >
        <Boundary name={item.name}>{mounted && preview}</Boundary>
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
        <Input
          {...UNTAGGED}
          readOnly
          autoFocus
          value={name}
          aria-label="Name to copy"
          size={name.length}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => setState("idle")}
          onKeyDown={(e) => e.key === "Escape" && setState("idle")}
          className="h-7 w-auto bg-background dark:bg-background"
        />
        <span className="text-xs text-muted-foreground">
          Copy with Ctrl/⌘ + C
        </span>
      </span>
    )
  }

  return (
    <span className="group/name flex items-center gap-2">
      <Button
        {...UNTAGGED}
        variant="ghost"
        size="sm"
        onClick={copy}
        onPointerDown={onPointerDown}
        className="cursor-default touch-none px-1 hover:bg-transparent dark:hover:bg-transparent"
      >
        {name}
      </Button>
      <span
        role="status"
        className={cn(
          "text-xs text-muted-foreground transition-opacity",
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

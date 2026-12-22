"use client"

// Quick tooltips for the editor's own buttons and fields, in place of the
// browser's slow ones. They read the `title` each control already has, so a
// new control needs nothing more: "Undo (⌘Z)" shows the name, then the keys.

import * as React from "react"

import { Kbd } from "@/components/ui/kbd"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"

const DELAY = 350
/** Moving on to another control within this long shows its tip at once. */
const WARM = 400
/** The editor's panels and bars; titles inside a card are the card's own. */
const UI = "aside, [data-edit-ui], [role=toolbar], [data-zoom-bar]"

/** "Undo (⌘Z)" → the words, and the keys when it ends in some. */
export function splitTip(title: string) {
  const m = /^(.*\S)\s+\(([^()]*[⌘⇧⌥⌃↵][^()]*|[A-Z0-9?])\)$/.exec(title)
  return m ? { text: m[1]!, keys: m[2]! } : { text: title, keys: "" }
}

type Tip = { title: string; box: DOMRect }

export function Tooltips() {
  const [tip, setTip] = React.useState<Tip | null>(null)

  React.useEffect(() => {
    let host: HTMLElement | null = null
    let title = ""
    let timer: ReturnType<typeof setTimeout> | undefined
    let shown = false
    let hiddenAt = 0

    const leave = () => {
      clearTimeout(timer)
      // Unless it was given a new one meanwhile (Undo to Redo, say).
      if (host && !host.hasAttribute("title")) host.setAttribute("title", title)
      host = null
      if (shown) hiddenAt = Date.now()
      shown = false
      setTip(null)
    }
    const over = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target : null
      if (host && target && host.contains(target)) return
      leave()
      const next = target?.closest<HTMLElement>("[title]")
      if (e.pointerType === "touch" || !next?.title || !next.closest(UI)) return
      host = next
      title = next.title
      // Taken off while it's pointed at, so the browser's doesn't show too.
      next.removeAttribute("title")
      timer = setTimeout(
        () => {
          if (!next.isConnected) return leave()
          shown = true
          setTip({ title, box: next.getBoundingClientRect() })
        },
        Date.now() - hiddenAt < WARM ? 0 : DELAY
      )
    }
    const out = (e: PointerEvent) => {
      if (!e.relatedTarget) leave()
    }
    document.addEventListener("pointerover", over)
    document.addEventListener("pointerout", out)
    window.addEventListener("pointerdown", leave, true)
    window.addEventListener("keydown", leave, true)
    window.addEventListener("wheel", leave, { capture: true, passive: true })
    return () => {
      leave()
      document.removeEventListener("pointerover", over)
      document.removeEventListener("pointerout", out)
      window.removeEventListener("pointerdown", leave, true)
      window.removeEventListener("keydown", leave, true)
      window.removeEventListener("wheel", leave, true)
    }
  }, [])

  if (!tip) return null
  const { text, keys } = splitTip(tip.title)
  const { left, top, width, height } = tip.box
  return (
    <TooltipProvider>
      <Tooltip open>
        {/* Stands where the control is: the controls aren't its children. */}
        <TooltipTrigger asChild>
          <span
            aria-hidden
            className="pointer-events-none fixed"
            style={{ left, top, width, height }}
          />
        </TooltipTrigger>
        <TooltipContent
          side="bottom"
          sideOffset={4}
          collisionPadding={8}
          className="pointer-events-none z-[90]"
        >
          {text}
          {keys && <Kbd className="whitespace-nowrap">{keys}</Kbd>}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * Canvas-local inline text editing. Click to edit in place; Enter or blur
 * keeps the text, Escape reverts it. Uncontrolled on purpose: the draft lives
 * in the DOM so moving, zooming or re-theming never resets it. Drafts are not
 * saved — reload restores the mock data.
 */
export function EditableText({
  value,
  label,
  className,
}: {
  value: string
  /** Accessible name, e.g. "Project name". */
  label: string
  className?: string
}) {
  const ref = React.useRef<HTMLSpanElement>(null)
  const before = React.useRef(value)

  // Set the text once outside React so it never reconciles over an edit.
  React.useLayoutEffect(() => {
    if (ref.current) ref.current.textContent = value
  }, [value])

  return (
    <span
      ref={ref}
      role="textbox"
      aria-label={label}
      tabIndex={0}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck={false}
      onFocus={(e) => {
        before.current = e.currentTarget.textContent ?? ""
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault()
          e.currentTarget.blur()
        } else if (e.key === "Escape") {
          e.preventDefault()
          e.currentTarget.textContent = before.current
          e.currentTarget.blur()
        }
      }}
      onBlur={(e) => {
        // An emptied field falls back to its last text rather than collapsing.
        if (!e.currentTarget.textContent?.trim())
          e.currentTarget.textContent = before.current
      }}
      className={cn(
        "-mx-1 cursor-text rounded-sm px-1 outline-none hover:bg-accent focus:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50",
        className
      )}
    />
  )
}

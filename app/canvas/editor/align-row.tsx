"use client"

import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
} from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"

import {
  type Align,
  alignSelection,
  alignState,
  distributeSelection,
} from "./align"

const ALIGN: {
  how: Align
  label: string
  keys: string
  icon: React.ReactNode
}[] = [
  {
    how: "left",
    label: "Align left",
    keys: "⌥A",
    icon: <AlignStartVertical />,
  },
  {
    how: "hcenter",
    label: "Align horizontal centres",
    keys: "⌥H",
    icon: <AlignCenterVertical />,
  },
  {
    how: "right",
    label: "Align right",
    keys: "⌥D",
    icon: <AlignEndVertical />,
  },
  {
    how: "top",
    label: "Align top",
    keys: "⌥W",
    icon: <AlignStartHorizontal />,
  },
  {
    how: "vcenter",
    label: "Align vertical centres",
    keys: "⌥V",
    icon: <AlignCenterHorizontal />,
  },
  {
    how: "bottom",
    label: "Align bottom",
    keys: "⌥S",
    icon: <AlignEndHorizontal />,
  },
]

/**
 * Figma's row at the top of the Design panel: align the selection (one
 * element aligns in its frame or card) and space three or more evenly.
 * Shown only for canvas-made elements, which are what can move.
 */
export function AlignRow() {
  const s = alignState()
  if (!s.align) return null
  return (
    <div role="toolbar" aria-label="Align" className="-mx-1 flex items-center">
      {ALIGN.map((a) => (
        <Button
          key={a.how}
          variant="ghost"
          size="icon-sm"
          aria-label={a.label}
          title={`${a.label} (${a.keys})`}
          onClick={() => alignSelection(a.how)}
        >
          {a.icon}
        </Button>
      ))}
      <Separator
        orientation="vertical"
        className="mx-1 h-4 data-vertical:self-center"
      />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Distribute horizontal spacing"
        title="Distribute horizontal spacing (⌃⌥H) — three or more elements"
        disabled={!s.distribute}
        onClick={() => distributeSelection("x")}
      >
        <AlignHorizontalDistributeCenter />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Distribute vertical spacing"
        title="Distribute vertical spacing (⌃⌥V) — three or more elements"
        disabled={!s.distribute}
        onClick={() => distributeSelection("y")}
      >
        <AlignVerticalDistributeCenter />
      </Button>
    </div>
  )
}

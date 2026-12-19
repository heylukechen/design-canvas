// Auto layout as CSS, the pure part: what a frame with auto layout looks like
// (direction, gap, padding, alignment, wrapping, fixed or hugging size) and
// how a layer in its flow fills the room (Figma's Fill container). The layers
// render with these (canvas-shapes.tsx, canvas-texts.tsx); the panel's
// section changes them (placed-extras.tsx).

import type * as React from "react"

import type { Nest } from "./nest"
import type { AutoLayout } from "./shapes-store"

const ALIGN = {
  start: "flex-start",
  center: "center",
  end: "flex-end",
  stretch: "stretch",
} as const
const JUSTIFY = {
  start: "flex-start",
  center: "center",
  end: "flex-end",
  between: "space-between",
} as const

/** The frame's own CSS. It hugs what's inside unless an axis is fixed. */
export function autoStyle(
  auto: AutoLayout,
  w: number,
  h: number
): React.CSSProperties {
  const px = auto.px ?? auto.pad
  const py = auto.py ?? auto.pad
  return {
    display: "flex",
    flexDirection: auto.dir,
    flexWrap: auto.wrap ? "wrap" : "nowrap",
    alignItems: ALIGN[auto.align ?? "start"],
    justifyContent: JUSTIFY[auto.justify ?? "start"],
    gap: auto.gap,
    paddingLeft: auto.pl ?? px,
    paddingRight: auto.pr ?? px,
    paddingTop: auto.pt ?? py,
    paddingBottom: auto.pb ?? py,
    ...(auto.sizeW === "fixed" ? { width: w } : {}),
    ...(auto.sizeH === "fixed" ? { height: h } : {}),
  }
}

/** min / max width and height as CSS (only those set). */
export const limitStyle = (
  n: Pick<Nest, "minW" | "maxW" | "minH" | "maxH">
): React.CSSProperties => ({
  ...(n.minW ? { minWidth: n.minW } : {}),
  ...(n.maxW ? { maxWidth: n.maxW } : {}),
  ...(n.minH ? { minHeight: n.minH } : {}),
  ...(n.maxH ? { maxHeight: n.maxH } : {}),
})

/**
 * A layer in the flow that fills: along the frame's direction it takes the
 * room left over (and shares it), across it it stretches. `fillW` / `fillH`
 * say the layout, not the layer's own size, now sets that side.
 */
export function flowChildStyle(
  n: Pick<Nest, "fillX" | "fillY">,
  dir: "row" | "column"
): { style: React.CSSProperties; fillW: boolean; fillH: boolean } {
  const style: React.CSSProperties = {}
  if (n.fillX) {
    if (dir === "row") {
      style.flex = "1 1 0"
      style.minWidth = 0
    } else style.alignSelf = "stretch"
  }
  if (n.fillY) {
    if (dir === "column") {
      style.flex = "1 1 0"
      style.minHeight = 0
    } else style.alignSelf = "stretch"
  }
  return { style, fillW: !!n.fillX, fillH: !!n.fillY }
}

/**
 * Where a dragged layer goes in a flow: past every layer whose middle the
 * pointer has passed. `mids` are the layers' middles along the direction.
 */
export const insertIndex = (mids: number[], pointer: number) =>
  mids.filter((m) => m < pointer).length

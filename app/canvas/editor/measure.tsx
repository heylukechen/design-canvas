"use client"

import { editor } from "./editor-store"
import { SPACING } from "./tokens"
import { inView, tools } from "./tools-store"
import { useFrameValue } from "./use-frame-value"

/**
 * Spacing overlays in screen space, re-read once per animation frame:
 * the selected element's padding and the gaps between its children, and —
 * while ⌥ is held — the distance from the selection to the element under
 * the pointer (or to its parent). Values are design px: screen distance over
 * the element's own scale, so they read the same at any canvas zoom.
 */

type Shade = {
  kind: "padding" | "gap"
  x: number
  y: number
  w: number
  h: number
  label?: string
}
type Line = { x1: number; y1: number; x2: number; y2: number; label: string }
type Box = { x: number; y: number; w: number; h: number; label?: string }
type Scene = { shades: Shade[]; lines: Line[]; boxes: Box[] }

/** "16" → "4 · 16px" on the spacing scale, else "17px". */
function spacing(px: number) {
  const v = Math.round(px * 10) / 10
  const token = SPACING.find((s) => parseFloat(s.value) === v)
  return token ? token.label : `${v}px`
}

const scaleOf = (el: HTMLElement, r: DOMRect) =>
  el.offsetWidth ? r.width / el.offsetWidth : 1

function paddingAndGaps(el: HTMLElement, out: Scene) {
  const r = el.getBoundingClientRect()
  const s = scaleOf(el, r)
  const cs = getComputedStyle(el)
  const n = (v: string) => parseFloat(v) || 0
  const four = (sides: string[]) =>
    sides.map(n) as [number, number, number, number]
  const [bt, br, bb, bl] = four([
    cs.borderTopWidth,
    cs.borderRightWidth,
    cs.borderBottomWidth,
    cs.borderLeftWidth,
  ])
  const [pt, pr, pb, pl] = four([
    cs.paddingTop,
    cs.paddingRight,
    cs.paddingBottom,
    cs.paddingLeft,
  ])
  const inner = {
    l: r.left + bl * s,
    t: r.top + bt * s,
    r: r.right - br * s,
    b: r.bottom - bb * s,
  }
  const add = (x: number, y: number, w: number, h: number, value: number) => {
    if (w > 0.5 && h > 0.5)
      out.shades.push({
        kind: "padding",
        x,
        y,
        w,
        h,
        label: value ? spacing(value) : undefined,
      })
  }
  add(inner.l, inner.t, inner.r - inner.l, pt * s, pt)
  add(inner.l, inner.b - pb * s, inner.r - inner.l, pb * s, pb)
  add(inner.l, inner.t + pt * s, pl * s, inner.b - inner.t - (pt + pb) * s, pl)
  add(
    inner.r - pr * s,
    inner.t + pt * s,
    pr * s,
    inner.b - inner.t - (pt + pb) * s,
    pr
  )

  if (!/(flex|grid)/.test(cs.display)) return
  const kids = [...el.children]
    .filter((k): k is HTMLElement => k instanceof HTMLElement)
    .filter((k) => !/(absolute|fixed)/.test(getComputedStyle(k).position))
    .map((k) => k.getBoundingClientRect())
    .filter((k) => k.width > 0 && k.height > 0)
  for (let i = 0; i < kids.length - 1; i++) {
    const a = kids[i]!
    const b = kids[i + 1]!
    const top = Math.max(a.top, b.top)
    const bottom = Math.min(a.bottom, b.bottom)
    const left = Math.max(a.left, b.left)
    const right = Math.min(a.right, b.right)
    if (b.left >= a.right - 0.5 && bottom > top) {
      const w = b.left - a.right
      if (w > 0.5)
        out.shades.push({
          kind: "gap",
          x: a.right,
          y: top,
          w,
          h: bottom - top,
          label: spacing(w / s),
        })
    } else if (b.top >= a.bottom - 0.5 && right > left) {
      const h = b.top - a.bottom
      if (h > 0.5)
        out.shades.push({
          kind: "gap",
          x: left,
          y: a.bottom,
          w: right - left,
          h,
          label: spacing(h / s),
        })
    }
  }
}

function distances(a: HTMLElement, b: HTMLElement, out: Scene) {
  const ra = a.getBoundingClientRect()
  const rb = b.getBoundingClientRect()
  const s = scaleOf(a, ra)
  const px = (d: number) => spacing(d / s)
  out.boxes.push({
    x: rb.x,
    y: rb.y,
    w: rb.width,
    h: rb.height,
    label: `${Math.round(rb.width / s)} × ${Math.round(rb.height / s)}`,
  })

  const contains = (o: DOMRect, i: DOMRect) =>
    i.left >= o.left - 0.5 &&
    i.right <= o.right + 0.5 &&
    i.top >= o.top - 0.5 &&
    i.bottom <= o.bottom + 0.5
  if (contains(rb, ra) || contains(ra, rb)) {
    // One inside the other: inner edge to outer edge on all four sides.
    const [i, o] = contains(rb, ra) ? [ra, rb] : [rb, ra]
    const cy = i.top + i.height / 2
    const cx = i.left + i.width / 2
    const push = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      d: number
    ) => {
      if (d > 0.5) out.lines.push({ x1, y1, x2, y2, label: px(d) })
    }
    push(o.left, cy, i.left, cy, i.left - o.left)
    push(i.right, cy, o.right, cy, o.right - i.right)
    push(cx, o.top, cx, i.top, i.top - o.top)
    push(cx, i.bottom, cx, o.bottom, o.bottom - i.bottom)
    return
  }
  // Apart: the gap on each axis where they don't overlap, drawn through the
  // middle of their shared span (or the selection's middle).
  const sharedY = Math.max(ra.top, rb.top) < Math.min(ra.bottom, rb.bottom)
  const sharedX = Math.max(ra.left, rb.left) < Math.min(ra.right, rb.right)
  const midY = sharedY
    ? (Math.max(ra.top, rb.top) + Math.min(ra.bottom, rb.bottom)) / 2
    : ra.top + ra.height / 2
  const midX = sharedX
    ? (Math.max(ra.left, rb.left) + Math.min(ra.right, rb.right)) / 2
    : ra.left + ra.width / 2
  if (rb.left >= ra.right)
    out.lines.push({
      x1: ra.right,
      y1: midY,
      x2: rb.left,
      y2: midY,
      label: px(rb.left - ra.right),
    })
  else if (ra.left >= rb.right)
    out.lines.push({
      x1: rb.right,
      y1: midY,
      x2: ra.left,
      y2: midY,
      label: px(ra.left - rb.right),
    })
  if (rb.top >= ra.bottom)
    out.lines.push({
      x1: midX,
      y1: ra.bottom,
      x2: midX,
      y2: rb.top,
      label: px(rb.top - ra.bottom),
    })
  else if (ra.top >= rb.bottom)
    out.lines.push({
      x1: midX,
      y1: rb.bottom,
      x2: midX,
      y2: ra.top,
      label: px(ra.top - rb.bottom),
    })
}

const EMPTY_SCENE: Scene = { shades: [], lines: [], boxes: [] }

export function MeasureOverlay() {
  const scene =
    useFrameValue(() => {
      const next: Scene = { shades: [], lines: [], boxes: [] }
      const first =
        editor.enabled && !editor.editing ? editor.live()[0] : undefined
      const sel = first && inView(first) ? first : undefined
      if (sel) {
        paddingAndGaps(sel, next)
        if (tools.measuring) {
          const hovered = editor.hovered
          const target =
            hovered && hovered !== sel && hovered.isConnected
              ? hovered
              : sel.parentElement?.closest<HTMLElement>("[data-src]")
          if (target) distances(sel, target, next)
        }
      }
      return next
    }) ?? EMPTY_SCENE

  return (
    <div className="pointer-events-none fixed inset-0 z-[45]" aria-hidden>
      {scene.shades.map((s, i) => (
        <div
          key={`s${i}`}
          className={
            s.kind === "padding"
              ? "absolute flex items-center justify-center bg-foreground/15"
              : "absolute flex items-center justify-center bg-[repeating-linear-gradient(45deg,var(--destructive)_0_1px,transparent_1px_5px)] opacity-60"
          }
          style={{ left: s.x, top: s.y, width: s.w, height: s.h }}
        >
          {s.label && Math.min(s.w, s.h) >= 12 && (
            <span className="text-xs font-medium rounded-sm bg-background/90 px-0.5 whitespace-nowrap text-foreground tabular-nums">
              {s.label}
            </span>
          )}
        </div>
      ))}
      {scene.boxes.map((b, i) => (
        <div
          key={`b${i}`}
          className="absolute outline-1 outline-destructive"
          style={{ left: b.x, top: b.y, width: b.w, height: b.h }}
        >
          {b.label && (
            <span className="text-xs font-medium absolute -bottom-5 left-0 rounded-sm bg-destructive px-1 whitespace-nowrap text-destructive-foreground tabular-nums">
              {b.label}
            </span>
          )}
        </div>
      ))}
      {scene.lines.map((l, i) => {
        const horizontal = l.y1 === l.y2
        return (
          <div
            key={`l${i}`}
            className="absolute flex items-center justify-center bg-destructive"
            style={
              horizontal
                ? { left: l.x1, top: l.y1, width: l.x2 - l.x1, height: 1 }
                : { left: l.x1, top: l.y1, width: 1, height: l.y2 - l.y1 }
            }
          >
            <span className="text-xs font-medium rounded-sm bg-destructive px-1 whitespace-nowrap text-destructive-foreground tabular-nums">
              {l.label}
            </span>
          </div>
        )
      })}
    </div>
  )
}

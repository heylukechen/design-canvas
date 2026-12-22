"use client"

import * as React from "react"

import { editor } from "./editor-store"
import {
  RULER,
  readCamera,
  tools,
  type Camera,
  type Guides,
} from "./tools-store"
import { useFrameValue, type Rect } from "./use-frame-value"

/**
 * Rulers along the top and left edges in canvas px, following the camera,
 * with the selection's extent marked. Drag out of a ruler to place a layout
 * guide; drag a guide back onto its ruler to remove it.
 */
export function Rulers() {
  const top = React.useRef<HTMLCanvasElement>(null)
  const left = React.useRef<HTMLCanvasElement>(null)
  // Redraw when the camera, the window, the selection or the theme changes.
  const view = useFrameValue(() => {
    const r = editor.live()[0]?.getBoundingClientRect()
    return {
      cam: readCamera(),
      w: innerWidth,
      h: innerHeight,
      sel: r && { x: r.x, y: r.y, width: r.width, height: r.height },
      theme: document.documentElement.className,
    }
  })
  const camera = view?.cam ?? readCamera()
  React.useEffect(() => {
    if (!view) return
    if (top.current) drawRuler(top.current, "x", view.cam, view.sel)
    if (left.current) drawRuler(left.current, "y", view.cam, view.sel)
  }, [view])

  return (
    <>
      <canvas
        ref={top}
        aria-label="Horizontal ruler. Drag down to add a guide."
        className="fixed top-0 left-0 z-[46] w-full cursor-default touch-none"
        style={{ height: RULER }}
        onPointerDown={(e) => startGuideDrag(e, "h", camera)}
      />
      <canvas
        ref={left}
        aria-label="Vertical ruler. Drag right to add a guide."
        className="fixed top-0 left-0 z-[46] h-full cursor-default touch-none"
        style={{ width: RULER }}
        onPointerDown={(e) => startGuideDrag(e, "v", camera)}
      />
      <div
        className="fixed top-0 left-0 z-[47] border-r border-b border-border bg-background"
        style={{ width: RULER, height: RULER }}
        aria-hidden
      />
      <GuideLines camera={camera} />
    </>
  )
}

function GuideLines({ camera }: { camera: Camera }) {
  React.useSyncExternalStore(tools.subscribe, tools.getVersion, () => 0)
  const { h, v } = tools.guides
  // Guides are in canvas space; the screen-sizes view covers the canvas.
  if (tools.sizesItem) return null
  return (
    <div className="pointer-events-none fixed inset-0 z-[45]" aria-hidden>
      {h.map((y, i) => (
        <GuideLine
          key={`h${i}`}
          axis="h"
          index={i}
          at={camera.y + y * camera.z}
          value={y}
        />
      ))}
      {v.map((x, i) => (
        <GuideLine
          key={`v${i}`}
          axis="v"
          index={i}
          at={camera.x + x * camera.z}
          value={x}
        />
      ))}
    </div>
  )
}

function GuideLine({
  axis,
  index,
  at,
  value,
}: {
  axis: keyof Guides
  index: number
  at: number
  value: number
}) {
  const horizontal = axis === "h"
  return (
    // A 7px hit area around a 1px line; only the hit area takes the pointer.
    <div
      className="pointer-events-auto absolute flex cursor-default touch-none items-center justify-center"
      style={
        horizontal
          ? { left: 0, right: 0, top: at - 3, height: 7 }
          : { top: 0, bottom: 0, left: at - 3, width: 7 }
      }
      title={`Guide at ${Math.round(value)}px — drag onto the ruler to remove`}
      onPointerDown={(e) => moveGuide(e, axis, index)}
    >
      <div
        className={
          horizontal
            ? "h-px w-full bg-destructive"
            : "h-full w-px bg-destructive"
        }
      />
      <span
        className="text-xs font-medium absolute rounded-sm bg-destructive px-1 text-destructive-foreground tabular-nums"
        style={
          horizontal
            ? { left: RULER + 4, top: -16 }
            : { top: RULER + 4, left: 6 }
        }
      >
        {Math.round(value)}
      </span>
    </div>
  )
}

const toCanvas = (screen: number, offset: number, z: number) =>
  (screen - offset) / z

function startGuideDrag(
  e: React.PointerEvent,
  axis: keyof Guides,
  cam: Camera
) {
  if (e.button !== 0) return
  e.preventDefault()
  const value =
    axis === "h"
      ? toCanvas(e.clientY, cam.y, cam.z)
      : toCanvas(e.clientX, cam.x, cam.z)
  const index = tools.addGuide(axis, Math.round(value))
  if (index >= 0) followPointer(e, axis, index)
}

function moveGuide(e: React.PointerEvent, axis: keyof Guides, index: number) {
  if (e.button !== 0) return
  e.preventDefault()
  e.stopPropagation()
  followPointer(e, axis, index)
}

/** Drag a guide with the pointer; dropping it on its ruler removes it. */
function followPointer(
  e: React.PointerEvent,
  axis: keyof Guides,
  index: number
) {
  const target = e.currentTarget as HTMLElement
  target.setPointerCapture(e.pointerId)
  const onMove = (ev: PointerEvent) => {
    const cam = readCamera()
    const at =
      axis === "h"
        ? toCanvas(ev.clientY, cam.y, cam.z)
        : toCanvas(ev.clientX, cam.x, cam.z)
    tools.moveGuide(axis, index, Math.round(at))
  }
  const onUp = (ev: PointerEvent) => {
    target.removeEventListener("pointermove", onMove)
    target.removeEventListener("pointerup", onUp)
    target.removeEventListener("pointercancel", onUp)
    const onRuler = axis === "h" ? ev.clientY <= RULER : ev.clientX <= RULER
    if (onRuler || ev.type === "pointercancel") {
      tools.removeGuide(axis, index)
      return
    }
    const cam = readCamera()
    const at =
      axis === "h"
        ? toCanvas(ev.clientY, cam.y, cam.z)
        : toCanvas(ev.clientX, cam.x, cam.z)
    tools.moveGuide(axis, index, Math.round(at), true)
  }
  target.addEventListener("pointermove", onMove)
  target.addEventListener("pointerup", onUp)
  target.addEventListener("pointercancel", onUp)
}

/** Tick spacing in canvas px that keeps labels at least ~60 screen px apart. */
function tickStep(z: number) {
  const min = 60 / z
  const pow = 10 ** Math.floor(Math.log10(min))
  return [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= min) ?? pow * 10
}

function drawRuler(
  canvas: HTMLCanvasElement,
  axis: "x" | "y",
  cam: Camera,
  sel: Rect | undefined
) {
  const dpr = window.devicePixelRatio || 1
  const length = axis === "x" ? innerWidth : innerHeight
  const w = axis === "x" ? length : RULER
  const h = axis === "x" ? RULER : length
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr
    canvas.height = h * dpr
  }
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  // Theme tokens live on the body (the ks-theme class), so read them there.
  const css = getComputedStyle(document.body)
  const color = (v: string) => css.getPropertyValue(v).trim() || "#888"
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = color("--background")
  ctx.fillRect(0, 0, w, h)

  const offset = axis === "x" ? cam.x : cam.y
  // The selection's extent, so you can read where it sits.
  if (sel) {
    const a = axis === "x" ? sel.x : sel.y
    const b = axis === "x" ? sel.x + sel.width : sel.y + sel.height
    ctx.fillStyle = color("--foreground")
    ctx.globalAlpha = 0.15
    if (axis === "x") ctx.fillRect(a, 0, b - a, h)
    else ctx.fillRect(0, a, w, b - a)
    ctx.globalAlpha = 1
  }

  const step = tickStep(cam.z)
  const first = Math.floor(toCanvas(0, offset, cam.z) / step) * step
  ctx.strokeStyle = color("--muted-foreground")
  ctx.fillStyle = color("--muted-foreground")
  ctx.font = `10px ${css.fontFamily}`
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let v = first; offset + v * cam.z < length; v += step / 5) {
    const p = Math.round(offset + v * cam.z) + 0.5
    const major = Math.abs(v / step - Math.round(v / step)) < 1e-6
    const tick = major ? RULER * 0.6 : RULER * 0.25
    if (axis === "x") {
      ctx.moveTo(p, RULER)
      ctx.lineTo(p, RULER - tick)
    } else {
      ctx.moveTo(RULER, p)
      ctx.lineTo(RULER - tick, p)
    }
    if (major) {
      const label = String(Math.round(v))
      if (axis === "x") ctx.fillText(label, p + 3, 10)
      else {
        ctx.save()
        ctx.translate(10, p - 3)
        ctx.rotate(-Math.PI / 2)
        ctx.fillText(label, 0, 0)
        ctx.restore()
      }
    }
  }
  ctx.stroke()
  ctx.strokeStyle = color("--border")
  ctx.beginPath()
  if (axis === "x") {
    ctx.moveTo(0, RULER - 0.5)
    ctx.lineTo(w, RULER - 0.5)
  } else {
    ctx.moveTo(RULER - 0.5, 0)
    ctx.lineTo(RULER - 0.5, h)
  }
  ctx.stroke()
}

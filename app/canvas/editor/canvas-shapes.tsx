"use client"

import * as React from "react"
import { createPortal } from "react-dom"

import { pinKids } from "./arrange"
import { images } from "./images-store"
import { autoStyle, flowChildStyle, limitStyle } from "./auto-layout"
import { editor } from "./editor-store"
import {
  BOX_HANDLES,
  BoxHandles,
  dragResize,
  dragRotate,
  LineHandles,
} from "./handles"
import {
  dropTarget,
  hostOf,
  inFlow,
  isLoose,
  placeStyle,
  stateAttrs,
  usePlacedLayer,
} from "./nesting"
import {
  type CanvasShape,
  type DrawnKind,
  type Grid,
  SHAPE_NAMES,
  type ShapeKind,
  shapeName,
  shapes,
  shapeSrc,
} from "./shapes-store"
import { openStep } from "./placed-history"
import { trackPointer } from "./placed-store"
import { readCamera, tools } from "./tools-store"

/**
 * Shapes drawn on the canvas, as in Figma: Rectangle (R), Ellipse (O), Line
 * (L) and Frame (F). Drag to draw (Shift keeps it square or the line
 * straight), click for a default size. Like canvas texts, each is a real
 * element on the card it was drawn on, or on the canvas, tagged so the editor
 * selects it, styles it with the panel's controls (fill, border, radius) and
 * deletes it with Backspace; handles on its corners and edges resize it (a
 * line has one on each end). Its styles are change
 * records; shapes-store.ts keeps what it is, where it sits and its size. The
 * export lists it as an element to add.
 */

const DRAWN: DrawnKind[] = ["rect", "ellipse", "line", "frame"]

// A click without a drag makes one of these, as Figma's 100 × 100.
const DEFAULT: Record<DrawnKind, { w: number; h: number }> = {
  rect: { w: 100, h: 100 },
  ellipse: { w: 100, h: 100 },
  line: { w: 120, h: 0 },
  frame: { w: 320, h: 200 },
}
const SECTION_SIZE = { w: 600, h: 400 }

const elementOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-canvas-shape="${CSS.escape(id)}"]`)

const shapeOf = (el: HTMLElement) => {
  const id = el.getAttribute("data-canvas-shape")
  return (id && shapes.get(id)) || null
}

/** Delete a shape (and what's in it) and forget its edits. */
export function removeShape(el: HTMLElement) {
  const s = shapeOf(el)
  if (!s) return false
  editor.select(null)
  editor.forget(shapeSrc(s.id))
  shapes.remove(s.id)
  return true
}

// Default looks, as classes so the panel's edits (inline styles) win: a mid
// grey token like Figma's #D9D9D9 (muted would vanish into the canvas), and
// frames white with an outline.
const LOOK: Record<ShapeKind, string> = {
  rect: "bg-[var(--disabled-foreground)]",
  ellipse: "rounded-full bg-[var(--disabled-foreground)]",
  line: "bg-foreground",
  frame: "border border-[var(--disabled-foreground)] bg-background",
  // A group has no look of its own; it only holds its layers together.
  group: "",
}

export const isShapeTool = (t: string): t is DrawnKind =>
  (DRAWN as string[]).includes(t)

/** A section is a frame drawn with its own tool (⇧S), kept at the back. */
const LOOK_SECTION = "border border-border bg-background/60"

/** Renders every shape, the drawing surface for the shape tools, and handles. */
export function CanvasShapesLayer() {
  React.useSyncExternalStore(shapes.subscribe, shapes.getVersion, () => 0)
  React.useSyncExternalStore(images.subscribe, images.getVersion, () => 0)
  usePlacedLayer()
  React.useSyncExternalStore(tools.subscribe, tools.getVersion, () => 0)
  React.useSyncExternalStore(editor.subscribe, editor.getVersion, () => 0)
  const [host, setHost] = React.useState<HTMLElement | null>(null)
  const [draft, setDraft] = React.useState<{
    x: number
    y: number
    w: number
    h: number
  } | null>(null)

  // A surface inside the canvas viewport, above the cards, to draw on.
  React.useEffect(() => {
    const world = document.querySelector("[data-canvas-world]")
    if (!world) return
    const div = document.createElement("div")
    div.setAttribute("data-canvas-shape-surface", "")
    world.after(div)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- DOM the canvas owns, found after mount
    setHost(div)
    return () => div.remove()
  }, [])

  const tool = tools.designTool
  const section = tool === "section"
  const drawing =
    tools.mode === "design" && (isShapeTool(tool) || tool === "section")

  const draw = (e: React.PointerEvent) => {
    if (e.button !== 0 || !(isShapeTool(tool) || tool === "section")) return
    e.preventDefault()
    const kind: DrawnKind = tool === "section" ? "frame" : (tool as DrawnKind)
    const start = { x: e.clientX, y: e.clientY }
    const end = (ev: {
      clientX: number
      clientY: number
      shiftKey: boolean
    }) => {
      let dx = ev.clientX - start.x
      let dy = ev.clientY - start.y
      if (ev.shiftKey) {
        if (kind === "line") {
          // Straight: snap to 45° steps.
          const len = Math.hypot(dx, dy)
          const a =
            Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
          dx = Math.cos(a) * len
          dy = Math.sin(a) * len
        } else {
          const side = Math.max(Math.abs(dx), Math.abs(dy))
          dx = Math.sign(dx || 1) * side
          dy = Math.sign(dy || 1) * side
        }
      }
      return { dx, dy }
    }
    const box = (dx: number, dy: number) =>
      kind === "line"
        ? { x: start.x, y: start.y, w: dx, h: dy }
        : {
            x: Math.min(start.x, start.x + dx),
            y: Math.min(start.y, start.y + dy),
            w: Math.abs(dx),
            h: Math.abs(dy),
          }
    const onMove = (ev: PointerEvent) => {
      const { dx, dy } = end(ev)
      setDraft(box(dx, dy))
    }
    const onUp = (ev: PointerEvent | null) => {
      setDraft(null)
      // A cancelled gesture draws nothing.
      if (!ev) return
      const { dx, dy } = end(ev)
      const cam = readCamera()
      const clicked = Math.hypot(dx, dy) < 4
      // Into the frame, card or canvas under the press, as Figma does.
      const b = box(dx, dy)
      const at = kind === "line" || clicked ? start : { x: b.x, y: b.y }
      const { x, y, ...where } = dropTarget(at.x, at.y)
      let shape: Omit<CanvasShape, "id" | "item">
      if (kind === "line") {
        const len = clicked ? DEFAULT.line.w : Math.hypot(dx, dy) / cam.z
        const angle = clicked ? 0 : (Math.atan2(dy, dx) * 180) / Math.PI
        shape = { kind, x, y, w: len, h: 0, angle }
      } else {
        shape = clicked
          ? {
              kind,
              x,
              y,
              ...(section
                ? SECTION_SIZE
                : DEFAULT[kind as keyof typeof DEFAULT]),
              angle: 0,
            }
          : { kind, x, y, w: b.w / cam.z, h: b.h / cam.z, angle: 0 }
      }
      // Sections are top-level: drawn over a frame, one still lands on the card or canvas.
      const home = section ? { item: where.item } : where
      const id = shapes.add({
        ...shape,
        ...home,
        ...(section ? { section: true as const } : {}),
      })
      // Back to Select with the new shape selected, as in Figma.
      tools.setDesignTool("select")
      if (!id) return
      requestAnimationFrame(() => {
        const el = elementOf(id)
        if (el) editor.select(el)
      })
    }
    trackPointer(onMove, onUp)
  }

  const live = editor.live()
  const only = live.length === 1
  const selected = live[0]
  const selectedShape =
    selected && selected.hasAttribute("data-canvas-shape")
      ? shapeOf(selected)
      : null

  return (
    <>
      {shapes.list.map((s) => {
        const target = hostOf(s)
        if (!target) return null
        const line = s.kind === "line"
        const place = placeStyle(s)
        // Frames can cut off what sticks out of them.
        const clip = s.clip ? { overflow: "hidden" as const } : {}
        // A picture over the fill colour (Contain leaves the colour showing).
        let picture: React.CSSProperties = {}
        if (s.fillImage) {
          const url = images.urls.get(s.fillImage.file)
          if (!url) images.ensureUrl(s.fillImage.file)
          else
            picture = {
              backgroundImage: `url("${url}")`,
              backgroundSize: s.fillImage.fit,
              backgroundPosition: "center",
              backgroundRepeat: "no-repeat",
            }
        }
        // In an auto layout, a layer can fill the room the layout gives it.
        const dir = inFlow(s) ? shapes.get(s.parent!)?.auto?.dir : undefined
        const flowing = dir ? flowChildStyle(s, dir) : null
        const el = (
          <div
            data-src={shapeSrc(s.id)}
            data-layer={shapeName(s)}
            data-kind={s.kind === "line" ? "vector" : s.kind}
            data-section={s.section ? "" : undefined}
            data-canvas-shape={s.id}
            data-auto={s.auto ? s.auto.dir : undefined}
            {...stateAttrs(s)}
            className={`absolute ${s.section ? "" : "z-[1]"} ${s.section ? LOOK_SECTION : LOOK[s.kind]}`}
            style={
              line
                ? {
                    ...place,
                    top: inFlow(s) ? undefined : s.y - 1,
                    width: Math.max(1, s.w),
                    height: 2,
                    transform: `rotate(${s.angle}deg)`,
                    transformOrigin: "0 50%",
                  }
                : s.auto
                  ? {
                      // Auto layout hugs what's inside unless a side is
                      // fixed, as Figma's does.
                      ...place,
                      ...clip,
                      ...picture,
                      ...autoStyle(s.auto, s.w, s.h),
                      ...limitStyle(s),
                      ...flowing?.style,
                      ...(flowing?.fillW ? { width: undefined } : {}),
                      ...(flowing?.fillH ? { height: undefined } : {}),
                    }
                  : {
                      ...place,
                      // A section sits behind everything else.
                      ...(s.section && s.z === undefined ? { zIndex: 0 } : {}),
                      ...clip,
                      ...picture,
                      ...flowing?.style,
                      ...limitStyle(s),
                      ...(flowing?.fillW ? {} : { width: s.w }),
                      ...(flowing?.fillH ? {} : { height: s.h }),
                    }
            }
          >
            {s.kind === "frame" && s.grid && tools.grids && (
              <GridOverlay grid={s.grid} />
            )}
          </div>
        )
        // Loose shapes sit in the world, marked so the editor can hit them.
        return createPortal(
          isLoose(s) ? <div data-canvas-free="">{el}</div> : el,
          target,
          s.id
        )
      })}
      {drawing &&
        host &&
        createPortal(
          <div
            aria-label={`${section ? "Section" : SHAPE_NAMES[tool as ShapeKind]} tool: drag to draw`}
            className="absolute inset-0 cursor-crosshair touch-none"
            onPointerDown={draw}
          />,
          host
        )}
      {draft &&
        createPortal(
          tool === "line" ? (
            <div
              aria-hidden
              className="pointer-events-none fixed z-[60] h-0.5 origin-left bg-brand-from"
              style={{
                left: draft.x,
                top: draft.y,
                width: Math.hypot(draft.w, draft.h),
                transform: `rotate(${Math.atan2(draft.h, draft.w)}rad)`,
              }}
            />
          ) : (
            <div
              aria-hidden
              className={`pointer-events-none fixed z-[60] border border-brand-from bg-brand-from/10 ${tool === "ellipse" ? "rounded-full" : ""}`}
              style={{
                left: draft.x,
                top: draft.y,
                width: draft.w,
                height: draft.h,
              }}
            />
          ),
          document.body
        )}
      {/* One shape selected: handles to resize it. A group is as big as
          what's in it; an auto layout hugs a side unless it's fixed; a layer
          in a flow has no position to resize from the left or top, and none
          on a side the layout fills. */}
      {only &&
        selectedShape &&
        tools.designTool !== "scale" &&
        !selectedShape.locked &&
        (selectedShape.kind === "line" ? (
          !inFlow(selectedShape) && (
            <LineHandles
              line={selectedShape}
              onChange={(next, save) =>
                shapes.update(selectedShape.id, next, save)
              }
            />
          )
        ) : (
          <ShapeHandles el={selected!} shape={selectedShape} />
        ))}
    </>
  )
}

/** A frame's column grid, drawn over it: columns between margins, as Figma's. */
function GridOverlay({ grid }: { grid: Grid }) {
  return (
    <div
      aria-hidden
      data-canvas-aid=""
      className="pointer-events-none absolute inset-y-0 z-[2] flex"
      style={{ left: grid.margin, right: grid.margin, gap: grid.gutter }}
    >
      {Array.from({ length: grid.cols }, (_, i) => (
        <div key={i} className="h-full flex-1 bg-destructive/10" />
      ))}
    </div>
  )
}

/** The handles a box shape may have: see where they're drawn above. */
function handlesOf(s: CanvasShape) {
  if (s.kind === "group") return []
  const flow = inFlow(s)
  // A side the layout sets: filled by the parent flow, or hugging.
  const canW = !(flow && s.fillX) && (!s.auto || s.auto.sizeW === "fixed")
  const canH = !(flow && s.fillY) && (!s.auto || s.auto.sizeH === "fixed")
  return BOX_HANDLES.filter(
    (h) =>
      (h.hx === 0 || canW) &&
      (h.hy === 0 || canH) &&
      (!flow || (h.hx >= 0 && h.hy >= 0))
  )
}

function ShapeHandles({ el, shape }: { el: HTMLElement; shape: CanvasShape }) {
  const handles = handlesOf(shape)
  const flow = inFlow(shape)
  // Turned by a handle above it, unless the flow places it.
  const canRotate = !flow
  if (!handles.length && !canRotate) return null
  return (
    <BoxHandles
      el={el}
      handles={handles}
      rot={shape.rot}
      onRotate={
        canRotate
          ? (e) =>
              dragRotate({
                el,
                rot: shape.rot ?? 0,
                press: e,
                apply: (rot, save) =>
                  shapes.update(shape.id, { rot: rot || undefined }, save),
              })
          : undefined
      }
      onStart={(handle, e) => {
        // A frame's layers follow it as their constraints say; the drag and
        // what it moves are one undo step.
        const pin = pinKids(shape.id)
        const release = openStep()
        // In a flow the layout places it: only its size changes.
        const set = (
          { x, y, w, h }: { x: number; y: number; w: number; h: number },
          save: boolean
        ) => shapes.update(shape.id, flow ? { w, h } : { x, y, w, h }, save)
        dragResize({
          el,
          from: shape,
          handle,
          press: e,
          rot: shape.rot,
          apply: (next, save) => {
            if (!save) {
              set(next, false)
              pin(next.w, next.h, false)
              return
            }
            editor.batch(() => {
              set(next, true)
              pin(next.w, next.h, true)
              release()
            })
          },
        })
      }}
    />
  )
}

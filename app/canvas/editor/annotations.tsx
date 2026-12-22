"use client"

import * as React from "react"
import { createPortal } from "react-dom"

import { Textarea } from "@/components/ui/textarea"

import {
  ANNOTATION_COLORS,
  annotations,
  type Annotation,
  type AnnotateTool,
  type Near,
  type Point,
} from "./annotations-store"
import { arrangeMenu } from "./arrange-menu"
import { pickImage } from "./canvas-images"
import { shortSrc, srcOf } from "./editor-store"
import { ownText } from "./own-text"
import { readCamera, tools, type Camera, type DesignTool } from "./tools-store"
import { useFrameValue } from "./use-frame-value"

/**
 * The annotation layer: draws every annotation over the canvas, following
 * the camera and the card each one is pinned to, and — while an annotation
 * tool is in hand (Annotate mode) — takes the pointer to draw. P pen,
 * A arrow, B box, N note (T in Annotate mode), V select; Backspace deletes the selection, ⌘Z undoes, Esc puts the
 * tool down. Space-drag and the wheel still move the canvas.
 */

type Frame = { cam: Camera; origins: Record<string, Point> }
type Draft =
  | { kind: "pen"; item: string | null; near?: Near; points: Point[] }
  | {
      kind: "arrow" | "box"
      item: string | null
      near?: Near
      from: Point
      to: Point
    }
  | { kind: "move"; id: string; start: Point; delta: Point }

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable || t.matches("input, textarea, select"))

const inside = (r: DOMRect, x: number, y: number) =>
  x >= r.left && x <= r.right && y >= r.top && y <= r.bottom

/** The canvas item under a point (topmost), and the deepest tagged element in it. */
function under(x: number, y: number): { item: string | null; near?: Near } {
  const items = [
    ...document.querySelectorAll<HTMLElement>("[data-canvas-item]"),
  ]
  const item = items
    .reverse()
    .find((el) => inside(el.getBoundingClientRect(), x, y))
  if (!item) return { item: null }
  let best: HTMLElement | null = null
  let area = Infinity
  for (const el of item.querySelectorAll<HTMLElement>("[data-src]")) {
    const r = el.getBoundingClientRect()
    if (inside(r, x, y) && r.width * r.height <= area) {
      best = el
      area = r.width * r.height
    }
  }
  const id = item.getAttribute("data-canvas-item")
  if (!best) return { item: id }
  const text = ownText(best)
  const label = `<${best.tagName.toLowerCase()}> ${shortSrc(srcOf(best))}${text ? ` "${text.slice(0, 60)}"` : ""}`
  return { item: id, near: { src: srcOf(best), label } }
}

function readFrame(): Frame {
  const cam = readCamera()
  const origins: Record<string, Point> = {}
  for (const el of document.querySelectorAll<HTMLElement>(
    "[data-canvas-item]"
  )) {
    const r = el.getBoundingClientRect()
    origins[el.getAttribute("data-canvas-item") ?? ""] = {
      x: (r.left - cam.x) / cam.z,
      y: (r.top - cam.y) / cam.z,
    }
  }
  return { cam, origins }
}

const ZERO = { x: 0, y: 0 }
const baseOf = (item: string | null, f: Frame) =>
  item ? (f.origins[item] ?? ZERO) : ZERO
const toCanvas = (x: number, y: number, cam: Camera) => ({
  x: (x - cam.x) / cam.z,
  y: (y - cam.y) / cam.z,
})

const SHAPE_KEYS: Record<string, DesignTool> = {
  r: "rect",
  o: "ellipse",
  l: "line",
  f: "frame",
}

const EMPTY_FRAME: Frame = { cam: { x: 0, y: 0, z: 1 }, origins: {} }

export function AnnotationsLayer() {
  React.useSyncExternalStore(
    annotations.subscribe,
    annotations.getVersion,
    () => 0
  )
  React.useSyncExternalStore(tools.subscribe, tools.getVersion, () => 0)
  // Follow the camera and the cards, re-rendering only when something moved.
  const frame = useFrameValue(readFrame) ?? EMPTY_FRAME
  const [draft, setDraft] = React.useState<Draft | null>(null)
  const [noteDraft, setNoteDraft] = React.useState<{
    id?: string
    item: string | null
    near?: Near
    at: Point
    text: string
  } | null>(null)
  const capture = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => annotations.load(), [])

  // Keys: tool shortcuts anywhere (P, A, B, N switch to Annotate; T and V
  // act in the current mode; R, O, L, F draw shapes); undo, delete and Esc
  // while annotating.
  React.useEffect(() => {
    const keys: Record<string, AnnotateTool> = {
      p: "pen",
      a: "arrow",
      b: "box",
      n: "note",
    }
    const onKeyDown = (e: KeyboardEvent) => {
      // The right-click menu has the keys while it's open.
      if (arrangeMenu.get() || isTyping(e.target)) return
      const mod = e.metaKey || e.ctrlKey
      const key = !mod && !e.altKey && !e.shiftKey ? e.key.toLowerCase() : ""
      const annotating = tools.mode === "annotate"
      let handled = true
      if (keys[key]) tools.setAnnotate(keys[key])
      else if (key === "t") {
        if (annotating) tools.setAnnotate("note")
        else
          tools.setDesignTool(tools.designTool === "text" ? "select" : "text")
      } else if (key === "i" && !annotating) {
        pickImage()
      } else if (SHAPE_KEYS[key]) {
        // Shapes, as in Figma: R, O, L, F (pressing again puts it down).
        const shape = SHAPE_KEYS[key]
        tools.setDesignTool(tools.designTool === shape ? "select" : shape)
      } else if (key === "h" && !annotating) {
        // Hand: drag anywhere to pan (pressing again puts it down).
        tools.setDesignTool(tools.designTool === "hand" ? "select" : "hand")
      } else if (key === "k" && !annotating) {
        // Scale: resize the selection with its text and spacing (pressing again puts it down).
        tools.setDesignTool(tools.designTool === "scale" ? "select" : "scale")
      } else if (
        !annotating &&
        !mod &&
        !e.altKey &&
        e.shiftKey &&
        e.code === "KeyS"
      ) {
        // ⇧S: the Section tool, as in Figma.
        tools.setDesignTool(
          tools.designTool === "section" ? "select" : "section"
        )
      } else if (key === "v") {
        if (annotating) tools.setAnnotate("select")
        else tools.setDesignTool("select")
      } else if (
        e.key === "Escape" &&
        !annotating &&
        tools.designTool !== "select"
      ) {
        tools.setDesignTool("select")
      } else if (!annotating) handled = false
      else if (mod && e.key.toLowerCase() === "z") {
        if (e.shiftKey) annotations.redo()
        else annotations.undo()
      } else if (
        (e.key === "Backspace" || e.key === "Delete") &&
        annotations.selected
      ) {
        annotations.remove(annotations.selected)
      } else if (e.key === "Escape") {
        setDraft(null)
        if (annotations.selected) annotations.select(null)
        else if (tools.annotate !== "select") tools.setAnnotate("select")
        else tools.setMode("design")
      } else handled = false
      if (handled) {
        e.preventDefault()
        e.stopImmediatePropagation()
      }
    }
    window.addEventListener("keydown", onKeyDown, { capture: true })
    return () =>
      window.removeEventListener("keydown", onKeyDown, { capture: true })
  }, [])

  // The drawing surface lives inside the canvas viewport, just above the
  // cards and below the canvas controls: wheel, trackpad and pinch reach the
  // canvas natively, and zoom buttons stay clickable while drawing.
  const [host, setHost] = React.useState<HTMLElement | null>(null)
  React.useEffect(() => {
    const world = document.querySelector("[data-canvas-world]")
    if (!world) return
    const div = document.createElement("div")
    div.setAttribute("data-canvas-annotation-surface", "")
    world.after(div)
    // The host is DOM the canvas owns, so it can only be found after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHost(div)
    return () => div.remove()
  }, [])

  // The canvas is covered by the screen-sizes view.
  if (tools.sizesItem) return null

  const { cam } = frame
  const screen = (p: Point, base: Point) => ({
    x: cam.x + (base.x + p.x) * cam.z,
    y: cam.y + (base.y + p.y) * cam.z,
  })
  const tool = tools.annotate

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || !tool) return
    e.preventDefault()
    const c = readCamera()
    const where = under(e.clientX, e.clientY)
    const base = baseOf(where.item, readFrame())
    const p = toCanvas(e.clientX, e.clientY, c)
    const rel = { x: p.x - base.x, y: p.y - base.y }
    if (tool === "select") {
      annotations.select(null)
      return
    }
    if (tool === "note") {
      setNoteDraft({ item: where.item, near: where.near, at: rel, text: "" })
      return
    }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    setDraft(
      tool === "pen"
        ? { kind: "pen", item: where.item, near: where.near, points: [rel] }
        : { kind: tool, item: where.item, near: where.near, from: rel, to: rel }
    )
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!draft) return
    const c = readCamera()
    const p = toCanvas(e.clientX, e.clientY, c)
    if (draft.kind === "move") {
      setDraft({
        ...draft,
        delta: { x: p.x - draft.start.x, y: p.y - draft.start.y },
      })
      return
    }
    const base = baseOf(draft.item, readFrame())
    const rel = { x: p.x - base.x, y: p.y - base.y }
    if (draft.kind === "pen") {
      const last = draft.points[draft.points.length - 1]!
      if (Math.hypot(rel.x - last.x, rel.y - last.y) * c.z >= 2)
        setDraft({ ...draft, points: [...draft.points, rel] })
    } else setDraft({ ...draft, to: rel })
  }

  const onPointerUp = () => {
    if (!draft) return
    const d = draft
    setDraft(null)
    const color = annotations.color
    if (d.kind === "move") {
      const a = annotations.list.find((x) => x.id === d.id)
      if (a && (d.delta.x || d.delta.y))
        annotations.update(a.id, shift(a, d.delta))
      return
    }
    const big = (from: Point, to: Point) =>
      Math.hypot(to.x - from.x, to.y - from.y) * cam.z >= 4
    if (d.kind === "pen" && d.points.length > 1) {
      annotations.add({
        kind: "pen",
        item: d.item,
        near: d.near,
        color,
        points: d.points.slice(0, 2000),
      })
    } else if ((d.kind === "arrow" || d.kind === "box") && big(d.from, d.to)) {
      // An arrow belongs to what it points at, a box to what's at its centre:
      // re-pin to the card and element there, converting to its coordinates.
      const f = readFrame()
      const oldBase = baseOf(d.item, f)
      const abs = (p: Point) => ({ x: oldBase.x + p.x, y: oldBase.y + p.y })
      const anchor =
        d.kind === "arrow"
          ? abs(d.to)
          : {
              x: (abs(d.from).x + abs(d.to).x) / 2,
              y: (abs(d.from).y + abs(d.to).y) / 2,
            }
      const where = under(
        f.cam.x + anchor.x * f.cam.z,
        f.cam.y + anchor.y * f.cam.z
      )
      const base = baseOf(where.item, f)
      const rel = (p: Point) => ({ x: abs(p).x - base.x, y: abs(p).y - base.y })
      annotations.add({
        kind: d.kind,
        item: where.item,
        near: where.near,
        color,
        from: rel(d.from),
        to: rel(d.to),
      })
    }
  }

  /** Select tool: grab an annotation to select and move it. */
  const grab = (a: Annotation) => (e: React.PointerEvent) => {
    if (tool !== "select" || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    annotations.select(a.id)
    capture.current?.setPointerCapture(e.pointerId)
    setDraft({
      kind: "move",
      id: a.id,
      start: toCanvas(e.clientX, e.clientY, readCamera()),
      delta: ZERO,
    })
  }

  const shown = annotations.list.map((a) =>
    draft?.kind === "move" && draft.id === a.id
      ? ({ ...a, ...shift(a, draft.delta) } as Annotation)
      : a
  )

  return (
    <>
      {tool &&
        host &&
        createPortal(
          <div
            ref={capture}
            aria-label="Annotation surface"
            className="absolute inset-0 cursor-crosshair touch-none"
            style={tool === "select" ? { cursor: "default" } : undefined}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => setDraft(null)}
          />,
          host
        )}
      <svg
        className="pointer-events-none fixed inset-0 z-[46] h-full w-full overflow-visible"
        aria-hidden
      >
        <defs>
          {Object.entries(ANNOTATION_COLORS).map(([name, color]) => (
            <marker
              key={name}
              id={`arrow-${name}`}
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M0,0 L10,5 L0,10 z" fill={color} />
            </marker>
          ))}
        </defs>
        {shown.map(
          (a) =>
            a.kind !== "note" && (
              <Shape
                key={a.id}
                a={a}
                screen={(p) => screen(p, baseOf(a.item, frame))}
                selected={annotations.selected === a.id}
                onGrab={tool === "select" ? grab(a) : undefined}
              />
            )
        )}
        {draft && draft.kind !== "move" && (
          <Shape
            a={
              { ...draft, id: "draft", color: annotations.color } as Annotation
            }
            screen={(p) => screen(p, baseOf(draft.item, frame))}
          />
        )}
      </svg>
      {shown.map((a) => {
        if (a.kind !== "note" || annotations.editing === a.id) return null
        const at = screen(a.at, baseOf(a.item, frame))
        return (
          <div
            key={a.id}
            className={`text-xs fixed z-[46] flex max-w-56 flex-col gap-1 rounded-md border-2 bg-background px-2 py-1 whitespace-pre-wrap text-foreground shadow-sm ${tool === "select" ? "pointer-events-auto" : "pointer-events-none"} ${annotations.selected === a.id ? "ring-2 ring-ring/50" : ""}`}
            style={{
              left: at.x,
              top: at.y,
              borderColor: ANNOTATION_COLORS[a.color],
            }}
            onPointerDown={grab(a)}
            onDoubleClick={() => {
              if (tool !== "select") return
              annotations.setEditing(a.id)
              setNoteDraft({
                id: a.id,
                item: a.item,
                near: a.near,
                at: a.at,
                text: a.text,
              })
            }}
          >
            {a.text}
          </div>
        )
      })}
      {noteDraft && (
        <NoteEditor
          at={screen(noteDraft.at, baseOf(noteDraft.item, frame))}
          initial={noteDraft.text}
          color={ANNOTATION_COLORS[annotations.color]}
          onDone={(text) => {
            const d = noteDraft
            setNoteDraft(null)
            annotations.setEditing(null)
            const clean = text.trim().slice(0, 1000)
            if (d.id) {
              if (!clean) annotations.remove(d.id)
              else if (clean !== d.text)
                annotations.update(d.id, { text: clean })
            } else if (clean) {
              annotations.add({
                kind: "note",
                item: d.item,
                near: d.near,
                color: annotations.color,
                at: d.at,
                text: clean,
              })
            }
          }}
        />
      )}
    </>
  )
}

function shift(a: Annotation, d: Point): Partial<Annotation> {
  const m = (p: Point) => ({ x: p.x + d.x, y: p.y + d.y })
  switch (a.kind) {
    case "pen":
      return { points: a.points.map(m) }
    case "note":
      return { at: m(a.at) }
    default:
      return { from: m(a.from), to: m(a.to) }
  }
}

function Shape({
  a,
  screen,
  selected,
  onGrab,
}: {
  a: Annotation
  screen: (p: Point) => Point
  selected?: boolean
  onGrab?: (e: React.PointerEvent) => void
}) {
  const color = ANNOTATION_COLORS[a.color]
  const common = {
    stroke: color,
    strokeWidth: 2.5,
    fill: "none",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  }
  // A wide invisible stroke makes thin lines easy to grab with the select tool.
  const hit = onGrab
    ? { pointerEvents: "stroke" as const, onPointerDown: onGrab }
    : {}
  let shape: React.ReactNode
  let path = ""
  if (a.kind === "pen") {
    path = a.points
      .map((p, i) => `${i ? "L" : "M"}${screen(p).x},${screen(p).y}`)
      .join(" ")
    shape = <path d={path} {...common} />
  } else if (a.kind === "arrow") {
    const f = screen(a.from)
    const t = screen(a.to)
    path = `M${f.x},${f.y} L${t.x},${t.y}`
    shape = <path d={path} {...common} markerEnd={`url(#arrow-${a.color})`} />
  } else if (a.kind === "box") {
    const f = screen(a.from)
    const t = screen(a.to)
    const x = Math.min(f.x, t.x)
    const y = Math.min(f.y, t.y)
    path = `M${x},${y} h${Math.abs(t.x - f.x)} v${Math.abs(t.y - f.y)} h${-Math.abs(t.x - f.x)} z`
    shape = <path d={path} {...common} />
  }
  return (
    <g>
      {selected && (
        <path
          d={path}
          stroke="var(--ring)"
          strokeWidth={8}
          strokeOpacity={0.35}
          fill="none"
        />
      )}
      {shape}
      {onGrab && (
        <path
          d={path}
          stroke="transparent"
          strokeWidth={14}
          fill="none"
          {...hit}
        />
      )}
    </g>
  )
}

function NoteEditor({
  at,
  initial,
  color,
  onDone,
}: {
  at: Point
  initial: string
  color: string
  onDone: (text: string) => void
}) {
  const ref = React.useRef<HTMLTextAreaElement>(null)
  const done = React.useRef(false)
  const finish = (text: string) => {
    if (done.current) return
    done.current = true
    onDone(text)
  }
  React.useEffect(() => {
    ref.current?.focus()
  }, [])
  return (
    <Textarea
      ref={ref}
      defaultValue={initial}
      aria-label="Note text"
      placeholder="Note…"
      rows={3}
      maxLength={1000}
      className="fixed z-[47] w-56 resize-none border-2 bg-background shadow-md dark:bg-background"
      style={{ left: at.x, top: at.y, borderColor: color }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault()
          finish(e.currentTarget.value)
        } else if (e.key === "Escape") {
          e.preventDefault()
          finish(initial)
        }
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  )
}

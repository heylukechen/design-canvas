"use client"

// The properties panel's first section, as in Figma's Design panel: where
// the selected layer sits and its size. Shapes and canvas texts move and
// resize through their stores; any other element gets W / H as a size edit.

import * as React from "react"

import { resizeFrameTo } from "./arrange"
import { components } from "./components-store"
import { editor } from "./editor-store"
import { NumberField, Section } from "./panel-fields"
import { type CanvasShape, shapes } from "./shapes-store"
import { texts } from "./texts-store"

const round = (n: number) => String(Math.round(n))

/**
 * Figma's first section: where the layer sits and its size. Shapes and
 * canvas texts move and resize through their stores; other elements get a
 * width and height edit like any other change.
 */
export function PositionSize({ el }: { el: HTMLElement }) {
  const shapeId = el.getAttribute("data-canvas-shape")
  const shape = shapeId ? shapes.list.find((s) => s.id === shapeId) : null
  const textId = el.getAttribute("data-canvas-text")
  const text = textId ? texts.list.find((t) => t.id === textId) : null
  const num = (v: string) => (Number.isFinite(+v) ? +v : null)

  const compId = el.getAttribute("data-canvas-component")
  const comp = compId ? components.get(compId) : undefined
  if (comp) {
    return (
      <Section title="Position & size">
        <Pair
          a={
            <NumberField
              wide
              signed
              prefix="X"
              label="X position"
              initial={round(comp.x)}
              onCommit={(v) =>
                num(v) !== null && components.move(comp.id, +v, comp.y, true)
              }
            />
          }
          b={
            <NumberField
              wide
              signed
              prefix="Y"
              label="Y position"
              initial={round(comp.y)}
              onCommit={(v) =>
                num(v) !== null && components.move(comp.id, comp.x, +v, true)
              }
            />
          }
        />
        <Pair
          a={
            <NumberField
              wide
              prefix="W"
              label="Width (empty for auto)"
              initial={comp.w ? round(comp.w) : ""}
              onCommit={(v) =>
                components.update(
                  comp.id,
                  { w: num(v) ? Math.max(8, +v) : undefined },
                  true
                )
              }
            />
          }
          b={
            <span className="type-small text-muted-foreground">
              {comp.w ? "Fixed width" : "Auto width"}
            </span>
          }
        />
      </Section>
    )
  }
  if (shape) {
    const line = shape.kind === "line"
    const set = (patch: Partial<CanvasShape>) =>
      shapes.update(shape.id, patch, true)
    return (
      <Section title="Position & size">
        <Pair
          a={
            <NumberField
              wide
              signed
              prefix="X"
              label="X position"
              initial={round(shape.x)}
              onCommit={(v) => num(v) !== null && set({ x: +v })}
            />
          }
          b={
            <NumberField
              wide
              signed
              prefix="Y"
              label="Y position"
              initial={round(shape.y)}
              onCommit={(v) => num(v) !== null && set({ y: +v })}
            />
          }
        />
        <Pair
          a={
            <NumberField
              wide
              prefix={line ? "L" : "W"}
              label={line ? "Length" : "Width"}
              initial={round(shape.w)}
              onCommit={(v) =>
                num(v) &&
                (shape.kind === "frame"
                  ? resizeFrameTo(shape.id, { w: Math.max(1, +v) })
                  : set({ w: Math.max(1, +v) }))
              }
            />
          }
          b={
            line ? (
              <NumberField
                wide
                signed
                prefix="°"
                label="Angle"
                initial={round(shape.angle)}
                onCommit={(v) => num(v) !== null && set({ angle: +v % 360 })}
              />
            ) : (
              <NumberField
                wide
                prefix="H"
                label="Height"
                initial={round(shape.h)}
                onCommit={(v) =>
                  num(v) &&
                  (shape.kind === "frame"
                    ? resizeFrameTo(shape.id, { h: Math.max(1, +v) })
                    : set({ h: Math.max(1, +v) }))
                }
              />
            )
          }
        />
      </Section>
    )
  }
  if (text) {
    return (
      <Section title="Position & size">
        <Pair
          a={
            <NumberField
              wide
              signed
              prefix="X"
              label="X position"
              initial={round(text.x)}
              onCommit={(v) =>
                num(v) !== null && texts.move(text.id, +v, text.y, true)
              }
            />
          }
          b={
            <NumberField
              wide
              signed
              prefix="Y"
              label="Y position"
              initial={round(text.y)}
              onCommit={(v) =>
                num(v) !== null && texts.move(text.id, text.x, +v, true)
              }
            />
          }
        />
        <Pair
          a={
            <NumberField
              wide
              prefix="W"
              label="Width (empty for auto)"
              initial={text.w ? round(text.w) : ""}
              onCommit={(v) =>
                texts.update(
                  text.id,
                  { w: num(v) ? Math.max(8, +v) : undefined },
                  true
                )
              }
            />
          }
          b={
            <span className="type-small text-muted-foreground">
              {text.w ? "Fixed width" : "Auto width"}
            </span>
          }
        />
      </Section>
    )
  }
  // Any other element: its size, as an edit for Claude to apply.
  const w = el.offsetWidth
  const h = el.offsetHeight
  const resize = (nw: number, nh: number) =>
    editor.apply(
      { width: `${Math.round(nw)}px`, height: `${Math.round(nh)}px` },
      {
        control: "size",
        label: "Size",
        from: (t) => `${t.offsetWidth} × ${t.offsetHeight}`,
        to: `${Math.round(nw)} × ${Math.round(nh)}`,
      }
    )
  return (
    <Section title="Size">
      <Pair
        a={
          <NumberField
            wide
            prefix="W"
            label="Width"
            initial={round(w)}
            onCommit={(v) => num(v) && resize(Math.max(1, +v), h)}
          />
        }
        b={
          <NumberField
            wide
            prefix="H"
            label="Height"
            initial={round(h)}
            onCommit={(v) => num(v) && resize(w, Math.max(1, +v))}
          />
        }
      />
    </Section>
  )
}

/** Two fields side by side, as Figma's X / Y and W / H. */
function Pair({ a, b }: { a: React.ReactNode; b: React.ReactNode }) {
  return (
    <div className="grid grid-cols-2 items-center gap-2">
      {a}
      {b}
    </div>
  )
}

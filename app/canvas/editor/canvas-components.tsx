"use client"

import * as React from "react"
import { createPortal } from "react-dom"

import { flowChildStyle } from "./auto-layout"
import {
  type CanvasComponent,
  componentSrc,
  components,
} from "./components-store"
import { BoxHandles, dragRotate } from "./handles"
import { editor } from "./editor-store"
import { flowKids } from "./entities"
import { images } from "./images-store"
import { texts } from "./texts-store"
import {
  type DropTarget,
  dropTarget,
  hostOf,
  inFlow,
  isLoose,
  placeStyle,
  stateAttrs,
  usePlacedLayer,
} from "./nesting"
import { onFrameRemoved, shapes } from "./shapes-store"
import { Boundary } from "../boundary"
import { libraryEntry, swapProps, withDefaults } from "../library"

/**
 * Design-system components placed from the Assets tab. Each renders the real
 * component (library.tsx) with the props it was given, in a wrapper tagged
 * like any canvas-made element so the editor selects, moves, groups and
 * deletes it. It's always picked whole: what's inside is the library's, so
 * the panel changes its props, not its parts. In Preview (E) it's live.
 * The export lists it as JSX to add.
 */

// A frame's components go with it.
onFrameRemoved((parent) => {
  for (const c of components.list.filter((c) => c.parent === parent)) {
    editor.forget(componentSrc(c.id))
    components.remove(c.id)
  }
})

const elementOf = (id: string) =>
  document.querySelector<HTMLElement>(
    `[data-canvas-component="${CSS.escape(id)}"]`
  )

/** Delete a placed component and forget its edits. */
export function removeComponent(el: HTMLElement) {
  const id = el.getAttribute("data-canvas-component")
  if (!id) return false
  editor.select(null)
  editor.forget(componentSrc(id))
  components.remove(id)
  return true
}

/**
 * Make a placed component another library component, in place: same spot,
 * size, layer name and order, keeping the props both have (a label, a
 * variant that still exists) and falling back to the new one's defaults for
 * the rest. One undo step. False when there's nothing to swap.
 */
export function swapComponent(id: string, kind: string) {
  const c = components.get(id)
  const to = libraryEntry(kind)
  if (!c || !to || c.kind === kind) return false
  components.update(
    id,
    { kind, props: swapProps(libraryEntry(c.kind), to, c.props) },
    true
  )
  return true
}

/**
 * Put a library component on the canvas: where `at` (a screen point) is, in
 * the frame or card under it — or the middle of the view when there's none.
 * Selects it. Null when the canvas holds as many as it can.
 */
export function addComponent(
  kind: string,
  at: { clientX: number; clientY: number } = {
    clientX: window.innerWidth / 2,
    clientY: window.innerHeight / 2,
  },
  into?: { item: string | null; parent?: string }
) {
  const entry = libraryEntry(kind)
  if (!entry) return null
  const drop = dropTarget(at.clientX, at.clientY)
  let where: DropTarget = drop
  if (into) {
    const frame = into.parent ? shapes.get(into.parent) : undefined
    // At the end of an auto layout's flow (every kind of layer counts);
    // in a plain frame, a little further along for each one already there.
    const flow = frame?.auto ? flowKids(frame.id) : []
    const inside = [
      ...shapes.list,
      ...texts.list,
      ...images.list,
      ...components.list,
    ].filter((r) => r.parent === into.parent).length
    const nudge = 16 + 16 * (inside % 10)
    where = {
      item: into.item,
      ...(into.parent ? { parent: into.parent } : {}),
      x: nudge,
      y: nudge,
      ...(frame?.auto
        ? {
            order: Math.max(-1, ...flow.map((k) => k.rec.order ?? 0)) + 1,
          }
        : {}),
    }
  }
  const id = components.add({ ...where, kind, props: {} })
  if (!id) return null
  requestAnimationFrame(() => {
    const el = elementOf(id)
    if (el) editor.select(el)
  })
  return id
}

/** Renders every placed component in place. */
export function CanvasComponentsLayer() {
  React.useSyncExternalStore(
    components.subscribe,
    components.getVersion,
    () => 0
  )
  React.useSyncExternalStore(editor.subscribe, editor.getVersion, () => 0)
  usePlacedLayer()
  // One selected component: a handle above it to turn it.
  const live = editor.live()
  const selected = live.length === 1 ? live[0] : null
  const selectedComponent = components.get(
    selected?.getAttribute("data-canvas-component") ?? ""
  )

  return (
    <>
      {components.list.map((c) => {
        const target = hostOf(c)
        if (!target) return null
        const entry = libraryEntry(c.kind)
        const dir = inFlow(c) ? shapes.get(c.parent!)?.auto?.dir : undefined
        const flowing = dir ? flowChildStyle({ fillX: c.fillX }, dir) : null
        const el = (
          <div
            data-src={componentSrc(c.id)}
            data-layer={entry?.name ?? "Component"}
            data-kind="instance"
            data-canvas-component={c.id}
            {...stateAttrs(c)}
            className="absolute z-[1] w-max max-w-none"
            style={{
              ...placeStyle(c),
              ...flowing?.style,
              width: flowing?.fillW ? undefined : c.w,
            }}
          >
            {/* Scaled (K): drawn bigger inside, so the box and its place stay
                in px. The width is its own, before the zoom. */}
            <div
              style={
                c.zoom
                  ? { zoom: c.zoom, width: c.w ? c.w / c.zoom : undefined }
                  : undefined
              }
            >
              {entry ? (
                // Keyed, so changing the prop that broke it tries again.
                <Boundary
                  key={`${c.kind}:${JSON.stringify(c.props)}`}
                  name={entry.name}
                >
                  {entry.render(withDefaults(entry, c.props))}
                </Boundary>
              ) : (
                <span className="text-xs rounded-md border border-dashed border-border px-2 py-1 text-muted-foreground">
                  Unknown component “{c.kind}”
                </span>
              )}
            </div>
          </div>
        )
        return createPortal(
          isLoose(c) ? <div data-canvas-free="">{el}</div> : el,
          target,
          c.id
        )
      })}
      {selected &&
        selectedComponent &&
        !selectedComponent.locked &&
        !inFlow(selectedComponent) && (
          <BoxHandles
            el={selected}
            handles={[]}
            rot={selectedComponent.rot}
            onStart={() => {}}
            onRotate={(e) =>
              dragRotate({
                el: selected,
                rot: selectedComponent.rot ?? 0,
                press: e,
                apply: (rot, save) =>
                  components.update(
                    selectedComponent.id,
                    { rot: rot || undefined },
                    save
                  ),
              })
            }
          />
        )}
    </>
  )
}

export type { CanvasComponent }

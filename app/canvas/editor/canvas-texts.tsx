"use client"

import * as React from "react"
import { createPortal } from "react-dom"

import { editor } from "./editor-store"
import { BoxHandles, dragResize, dragRotate, SIDE_HANDLES } from "./handles"
import {
  dropTarget,
  hostOf,
  inFlow,
  isLoose,
  placeStyle,
  stateAttrs,
  usePlacedLayer,
} from "./nesting"
import { onFrameRemoved, shapes } from "./shapes-store"
import { flowChildStyle } from "./auto-layout"
import { texts, textSrc } from "./texts-store"
import { trackPointer } from "./placed-store"
import { startTextEdit } from "./text-edit"
import { readCamera, tools } from "./tools-store"

/**
 * Text elements made on the canvas with the Text tool (T) — new design
 * content, unlike annotations. Each is a real element in the page: placed on
 * the card it was clicked on (so it moves with the card) or on the canvas,
 * tagged like preview elements so the editor selects it, styles it with the
 * same token controls and double-click edits its words. As in Figma, a click
 * makes text that grows as you type and a drag a fixed-width box that wraps.
 * Its styles and words
 * are ordinary change records; texts-store.ts keeps only that it exists,
 * where it sits and its first words. The export lists it as text to add.
 */

// A frame's texts go with it.
onFrameRemoved((parent) => {
  for (const t of texts.list.filter((t) => t.parent === parent)) {
    editor.forget(textSrc(t.id))
    texts.remove(t.id)
  }
})

const elementOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-canvas-text="${CSS.escape(id)}"]`)

/** Delete a canvas text and forget its edits. */
export function removeText(el: HTMLElement) {
  const id = el.getAttribute("data-canvas-text")
  if (!id) return false
  editor.select(null)
  editor.forget(textSrc(id))
  texts.remove(id)
  return true
}

/** Renders every canvas text in place, and the Text tool's click surface. */
export function CanvasTextsLayer() {
  React.useSyncExternalStore(texts.subscribe, texts.getVersion, () => 0)
  usePlacedLayer()
  React.useSyncExternalStore(tools.subscribe, tools.getVersion, () => 0)
  React.useSyncExternalStore(editor.subscribe, editor.getVersion, () => 0)
  const [host, setHost] = React.useState<HTMLElement | null>(null)
  const [draft, setDraft] = React.useState<DOMRect | null>(null)

  // One text selected (and not being typed in): its sides set its width.
  const live = editor.live()
  const selected = live.length === 1 ? live[0] : null
  const selectedText =
    (selected && texts.get(selected.getAttribute("data-canvas-text") ?? "")) ||
    null

  // A surface inside the canvas viewport, above the cards, for the Text tool.
  React.useEffect(() => {
    const world = document.querySelector("[data-canvas-world]")
    if (!world) return
    const div = document.createElement("div")
    div.setAttribute("data-canvas-text-surface", "")
    world.after(div)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- DOM the canvas owns, found after mount
    setHost(div)
    return () => div.remove()
  }, [])

  const place = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    const start = { x: e.clientX, y: e.clientY }
    const box = (ev: PointerEvent) =>
      new DOMRect(
        Math.min(start.x, ev.clientX),
        Math.min(start.y, ev.clientY),
        Math.abs(ev.clientX - start.x),
        Math.abs(ev.clientY - start.y)
      )
    const onMove = (ev: PointerEvent) => setDraft(box(ev))
    const onUp = (ev: PointerEvent | null) => {
      setDraft(null)
      // A cancelled gesture places nothing.
      if (!ev) return
      const b = box(ev)
      // A drag sets the box's width; a click (or a flick) leaves it to grow.
      const dragged = b.width >= 8
      const cam = readCamera()
      const at = dragged ? { x: b.left, y: b.top } : start
      // Into the frame, card or canvas under the press, as Figma does.
      const id = texts.add({
        ...dropTarget(at.x, at.y),
        text: "Text",
        ...(dragged ? { w: b.width / cam.z } : {}),
      })
      tools.setDesignTool("select")
      if (!id) return
      // Select it and type straight over "Text", as in Figma.
      requestAnimationFrame(() => {
        const el = elementOf(id)
        if (!el) return
        editor.select(el)
        startTextEdit(el)
      })
    }
    trackPointer(onMove, onUp)
  }

  return (
    <>
      {texts.list.map((t) => {
        const target = hostOf(t)
        if (!target) return null
        // In an auto layout, a text can fill the width the layout gives it.
        const dir = inFlow(t) ? shapes.get(t.parent!)?.auto?.dir : undefined
        const flowing = dir ? flowChildStyle({ fillX: t.fillX }, dir) : null
        const el = (
          <div
            data-src={textSrc(t.id)}
            data-layer="Text"
            data-canvas-text={t.id}
            {...stateAttrs(t)}
            className={`type-body absolute z-[1] text-foreground ${t.w || flowing?.fillW ? "break-words whitespace-pre-wrap" : "whitespace-pre"}`}
            style={{
              ...placeStyle(t),
              ...flowing?.style,
              ...(t.minW ? { minWidth: t.minW } : {}),
              ...(t.maxW ? { maxWidth: t.maxW } : {}),
              ...(t.list ? { paddingLeft: "1.5em" } : {}),
              width: flowing?.fillW ? undefined : t.w,
            }}
          >
            {t.text}
            {t.list && <ListMarkers kind={t.list} />}
          </div>
        )
        // Loose texts sit in the world, marked so the editor can hit them.
        return createPortal(
          isLoose(t) ? <div data-canvas-free="">{el}</div> : el,
          target,
          t.id
        )
      })}
      {selected &&
        selectedText &&
        tools.designTool !== "scale" &&
        !selectedText.locked &&
        !inFlow(selectedText) &&
        editor.editing !== selected && (
          <BoxHandles
            el={selected}
            handles={SIDE_HANDLES}
            rot={selectedText.rot}
            onRotate={(e) =>
              dragRotate({
                el: selected,
                rot: selectedText.rot ?? 0,
                press: e,
                apply: (rot, save) =>
                  texts.update(
                    selectedText.id,
                    { rot: rot || undefined },
                    save
                  ),
              })
            }
            onStart={(handle, e) =>
              dragResize({
                el: selected,
                // A text that grows with its words starts from how wide
                // it is now; dragging a side makes it a box that wraps.
                from: {
                  x: selectedText.x,
                  y: selectedText.y,
                  w: selected.offsetWidth,
                  h: selected.offsetHeight,
                },
                handle,
                press: e,
                min: 8,
                rot: selectedText.rot,
                // A turned text's top moves as its width changes.
                apply: ({ x, y, w }, save) =>
                  texts.update(selectedText.id, { x, y, w }, save),
              })
            }
          />
        )}
      {tools.designTool === "text" &&
        host &&
        createPortal(
          <div
            aria-label="Text tool: click to place text, or drag for a box"
            className="absolute inset-0 cursor-text touch-none"
            onPointerDown={place}
          />,
          host
        )}
      {draft &&
        createPortal(
          <div
            aria-hidden
            className="pointer-events-none fixed z-[60] border border-dashed border-foreground"
            style={{
              left: draft.left,
              top: draft.top,
              width: draft.width,
              height: Math.max(draft.height, 20),
            }}
          />,
          document.body
        )}
    </>
  )
}

/**
 * A bullet or a number at the start of each line of a list text, found by
 * measuring where each line's first letter is (a line that wraps still has
 * one marker). The words stay one plain text node, so typing over them and
 * the export keep working; the markers follow as the words change.
 */
function ListMarkers({ kind }: { kind: "bullet" | "number" }) {
  const ref = React.useRef<HTMLSpanElement>(null)
  const [tops, setTops] = React.useState<number[]>([])
  React.useEffect(() => {
    const host = ref.current?.parentElement
    if (!host) return
    const measure = () => {
      const node = [...host.childNodes].find(
        (n) => n.nodeType === Node.TEXT_NODE && !!(n as Text).data.trim()
      ) as Text | undefined
      const out: number[] = []
      if (node) {
        const z = readCamera().z || 1
        const top = host.getBoundingClientRect().top
        const range = document.createRange()
        let at = 0
        for (const line of node.data.split("\n")) {
          if (line.trim()) {
            const first = line.length - line.trimStart().length
            range.setStart(node, at + first)
            range.setEnd(node, at + first + 1)
            const r = range.getClientRects()[0]
            if (r) out.push(Math.round(((r.top - top) / z) * 10) / 10)
          }
          at += line.length + 1
        }
      }
      setTops((prev) =>
        prev.length === out.length && prev.every((v, i) => v === out[i])
          ? prev
          : out
      )
    }
    const frame = requestAnimationFrame(measure)
    const resize = new ResizeObserver(measure)
    resize.observe(host)
    const mutate = new MutationObserver(measure)
    mutate.observe(host, {
      childList: true,
      characterData: true,
      subtree: true,
    })
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      mutate.disconnect()
    }
  }, [])
  return (
    <span ref={ref} aria-hidden className="pointer-events-none select-none">
      {tops.map((top, i) => (
        <span key={i} className="absolute left-0" style={{ top }}>
          {kind === "bullet" ? "•" : `${i + 1}.`}
        </span>
      ))}
    </span>
  )
}

"use client"

import * as React from "react"
import { setOpacity } from "./apply-control"
import { CanvasTools } from "./canvas-tools"
import { startCardDrag } from "./card-drag"
import { editor, layerLabel, peersOf, shortSrc, srcOf } from "./editor-store"
import { entityOf } from "./entities"
import { copyAsPng, exportTarget } from "./export-actions"
import { topmost } from "./hit-order"
import { holdOpen } from "./placed-history" // undo for canvas-made elements
import { PropertiesPanel } from "./properties-panel"
import {
  canvasGestures,
  canvasView,
  publishHistory,
  publishSelectionRect,
} from "../camera"
import { removeImage } from "./canvas-images"
import { removeComponent } from "./canvas-components"
import { removeImport } from "./canvas-imports"
import { removeShape } from "./canvas-shapes"
import { removeText } from "./canvas-texts"
import { type Align, alignSelection, distributeSelection } from "./align"
import {
  deleteSelection,
  removeAutoLayout,
  reorderByDrag,
  restack,
  selectAllPlaced,
  selectSibling,
  toggleHidden,
  toggleLocked,
  ungroupSelection,
  wrapSelection,
} from "./arrange"
import { arrangeMenu } from "./arrange-menu"
import {
  copiesForDrag,
  copySelection,
  duplicateSelection,
  isCanvasCopy,
  leaveCopy,
  pasteCopy,
  pasteInPlace,
  takeCopy,
} from "./clipboard"
import { FrameTitles } from "./frame-titles"
import { Marquee, startMarquee } from "./marquee"
import { MultiResize } from "./multi-resize"
import { flushNudge, nudgeSelection, startMove } from "./move"
import { quickActions } from "./quick-actions"
import { shortcuts } from "./shortcuts"
import { copyProperties, pasteProperties } from "./style-clipboard"
import { SnapGuides } from "./snap-guides"
import { toBox, union } from "./snap"
import { startTextEdit } from "./text-edit"
import { inView, readCamera, tools } from "./tools-store"
import { THEME_CSS } from "./tokens"
import { Tooltips } from "./tooltips"
import { useFrameValue } from "./use-frame-value"

/**
 * Figma-style editing over the canvas previews. It relies on the data-src
 * tags from tooling/source-tag-loader.cjs, so it loads only where
 * next.config.ts turns those on (see ./canvas-editor-lazy.tsx). In edit
 * mode a click in a preview selects the element instead of using it; the
 * panel changes it with design tokens, and a double-click types over its
 * text. E toggles edit mode, R rulers and guides, X X-ray, ⌥ measures,
 * Esc clears the
 * selection, Shift+Enter / Enter select the parent / first child, and
 * Cmd/Ctrl+Z / Shift+Cmd/Ctrl+Z undo and redo. Edits are saved in this
 * browser and listed under Changes, which exports them for Claude to apply.
 */
export function CanvasEditor() {
  React.useSyncExternalStore(editor.subscribe, editor.getVersion, () => 0)
  React.useSyncExternalStore(tools.subscribe, tools.getVersion, () => 0)
  useEditorInput()

  // Tell the canvas what a plain drag means: a selection box on the empty
  // canvas with the Move tool, a pan from anywhere with the Hand tool.
  const design = editor.enabled && tools.mode === "design"
  const hand = design && tools.designTool === "hand"
  React.useEffect(() => {
    canvasGestures.marquee =
      design && (tools.designTool === "select" || tools.designTool === "scale")
    canvasGestures.hand = hand
    return () => {
      canvasGestures.marquee = false
      canvasGestures.hand = false
    }
  })
  // The camera bar's Zoom to selection asks for this.
  React.useEffect(() => {
    publishSelectionRect(selectionBox)
    // Card moves the host makes join the editor's undo stack.
    publishHistory((step) => editor.pushStep(step))
    return () => {
      publishSelectionRect(() => null)
      publishHistory(null)
    }
  }, [])

  return (
    <>
      <CanvasTools />
      <Tooltips />
      {THEME_CSS && <style>{THEME_CSS}</style>}
      {hand && <style>{HAND_CSS}</style>}
      {editor.enabled && (
        <>
          <style>{EDITING_CSS}</style>
          <SelectionOverlay />
          <FrameTitles />
          <SnapGuides />
          <Marquee />
          <MultiResize />
          <PropertiesPanel />
        </>
      )}
    </>
  )
}

/** The selection's box in canvas units, or null with nothing selected. */
function selectionBox() {
  const els = editor.live().filter((el) => {
    const r = el.getBoundingClientRect()
    return r.width > 0 || r.height > 0
  })
  if (!els.length) return null
  const b = union(els.map((el) => toBox(el.getBoundingClientRect())))
  return { x: b.l, y: b.t, w: b.r - b.l, h: b.b - b.t }
}

// The Hand tool pans from anywhere, so everything shows the grab cursor.
const HAND_CSS = `[aria-roledescription=canvas], [aria-roledescription=canvas] * { cursor: grab !important; }`

// ⌥ + a key aligns the selection, by key position (⌥ changes the letter).
const ALIGN_KEYS: Record<string, Align> = {
  KeyA: "left",
  KeyD: "right",
  KeyH: "hcenter",
  KeyV: "vcenter",
  KeyW: "top",
  KeyS: "bottom",
}

// Text entry keeps every key. Other controls (the panel's dropdowns keep focus
// after a pick) keep plain keys, for typeahead, but let undo/redo through.
const isTextEntry = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable || t.matches("input, textarea, select"))
const isControl = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  t.matches("[role=combobox], [role=listbox], [role=option]")

/**
 * The deepest tagged preview element under a point. Previews ignore the
 * pointer in edit mode (see EDITING_CSS), so this hit-tests their boxes
 * instead of asking the browser — which also keeps hover styles off.
 *
 * Also usable on an app's own pages (editor mode "page"), where the
 * scope is the page under `[data-edit-scope]` rather than the canvas.
 */
export function hitElement(e: {
  target: EventTarget | null
  clientX: number
  clientY: number
}) {
  if (!(e.target instanceof Element)) return null
  // Only presses on the canvas or a preview copy: not panels, toolbars or the
  // resize handles drawn over an image. On a page, not the editor's own UI.
  if (e.target.closest("[data-edit-ui], [data-radix-popper-content-wrapper]"))
    return null
  if (
    !e.target.closest(
      "[aria-roledescription=canvas], [data-canvas-copy], [data-edit-scope]"
    )
  )
    return null
  // Texts and images added on the canvas sit on top of the cards: hit them
  // first, topmost last-added, by their boxes (on empty canvas there's no card).
  const placed = [
    ...document.querySelectorAll<HTMLElement>(
      "[data-canvas-shape], [data-canvas-image], [data-canvas-text], [data-canvas-import], [data-canvas-component]"
    ),
  ].reverse()
  const hits = placed.filter((el) => {
    // Locked and hidden layers are picked from Layers only.
    if (el.closest("[data-canvas-locked], [data-canvas-hidden]")) return false
    const r = el.getBoundingClientRect()
    return (
      e.clientX >= r.left &&
      e.clientX <= r.right &&
      e.clientY >= r.top &&
      e.clientY <= r.bottom
    )
  })
  // A layer beats the frame it's in; between layers that just overlap, the
  // one painted on top wins (hit-order.ts).
  const hit = topmost(hits)
  if (hit) {
    const top = groupFirst(hit)
    // A placed component is picked whole: what's inside is the library's.
    if (hit.hasAttribute("data-canvas-component")) return hit
    // A reference is picked whole, as a frame is in Figma; once it (or
    // something in it) is selected, a click goes to the element inside.
    if (top === hit && hit.hasAttribute("data-canvas-import")) {
      const within = editor.live().some((s) => s === hit || hit.contains(s))
      return within ? deepest(hit, e) || hit : hit
    }
    return top
  }
  const item = e.target.closest(
    "[data-canvas-item], [data-canvas-copy], [data-edit-scope]"
  )
  return item ? deepest(item, e) : null
}

/**
 * As in Figma, a click on a layer in a group selects the group; once the
 * group (or something in it) is selected, the next click goes a level in.
 */
function groupFirst(el: HTMLElement) {
  const groups: HTMLElement[] = []
  for (
    let g = el.parentElement?.closest<HTMLElement>(
      '[data-canvas-shape][data-kind="group"]'
    );
    g;
    g = g.parentElement?.closest<HTMLElement>(
      '[data-canvas-shape][data-kind="group"]'
    )
  )
    groups.unshift(g)
  const sel = editor.live()
  return groups.find((g) => !sel.some((s) => s === g || g.contains(s))) ?? el
}

/** The smallest tagged element inside `root` under the point. */
function deepest(root: Element, e: { clientX: number; clientY: number }) {
  let best: HTMLElement | null = null
  let bestArea = Infinity
  for (const el of root.querySelectorAll<HTMLElement>("[data-src]")) {
    const r = el.getBoundingClientRect()
    const inside =
      e.clientX >= r.left &&
      e.clientX <= r.right &&
      e.clientY >= r.top &&
      e.clientY <= r.bottom
    // Ties go to the later, deeper element.
    if (inside && r.width * r.height > 0 && r.width * r.height <= bestArea) {
      best = el
      bestArea = r.width * r.height
    }
  }
  return best
}

// In edit mode previews take no pointer input: no hover or active styles to
// skew what the panel reads, and nothing to click, focus or follow. The item
// label and move handle are untagged, so copying and moving still work.
// (Texts on empty canvas keep the pointer: they have no hover styles, and a
// click on them must not fall through to the canvas and start a pan.)
const EDITING_CSS = `[data-canvas-item] [data-src], [data-canvas-copy] [data-src], [data-canvas-component] * { pointer-events: none; }`

/**
 * As in Figma, ⌥ pressed during a drag leaves a copy where the element
 * started, and letting go of ⌥ before the drop takes it away again. The
 * drag carries on with the element itself either way.
 */
function copyWhenAltPressed(el: HTMLElement) {
  const before = takeCopy(el)
  if (!before) return
  let copies: HTMLElement[] = []
  let making: Promise<void> | null = null
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Alt" || copies.length || making) return
    making = leaveCopy(before).then((els) => {
      copies = els
      making = null
    })
  }
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key !== "Alt") return
    const take = () => {
      if (!copies.length) return
      copies.forEach((c) => {
        if (
          !removeText(c) &&
          !removeImage(c) &&
          !removeShape(c) &&
          !removeComponent(c)
        )
          removeImport(c)
      })
      copies = []
      // Removing clears the selection; the dragged element keeps it.
      editor.select(el)
    }
    if (making) void making.then(take)
    else take()
  }
  // Done when the drag is: released, cancelled or the window lost.
  const onUp = () => {
    window.removeEventListener("keydown", onKeyDown, { capture: true })
    window.removeEventListener("keyup", onKeyUp, { capture: true })
    window.removeEventListener("pointerup", onUp)
    window.removeEventListener("pointercancel", onUp)
    window.removeEventListener("blur", onUp)
  }
  window.addEventListener("keydown", onKeyDown, { capture: true })
  window.addEventListener("keyup", onKeyUp, { capture: true })
  window.addEventListener("pointerup", onUp)
  window.addEventListener("pointercancel", onUp)
  window.addEventListener("blur", onUp)
}

/**
 * ⌥-drag: copies appear where `els` are and the drag carries them. The
 * copies take a couple of frames to mount; a release before then just
 * leaves them.
 */
function altDrag(els: HTMLElement[], e: PointerEvent) {
  const start = { clientX: e.clientX, clientY: e.clientY }
  let released = false
  const up = () => (released = true)
  window.addEventListener("pointerup", up, { once: true })
  // The copies and the move they make are one undo step, as in Figma.
  void holdOpen(async () => {
    const done = untilReleased()
    const copies = await copiesForDrag(els)
    window.removeEventListener("pointerup", up)
    // Already copies: ⌥ let go mid-drag keeps them (no second copy).
    if (copies.length && !released) startMove(copies, start)
    await done
  })
}

/** Resolves when the pointer is let go (or the gesture is lost). */
function untilReleased() {
  return new Promise<void>((resolve) => {
    const end = () => {
      window.removeEventListener("pointerup", end)
      window.removeEventListener("pointercancel", end)
      window.removeEventListener("blur", end)
      resolve()
    }
    window.addEventListener("pointerup", end)
    window.addEventListener("pointercancel", end)
    window.addEventListener("blur", end)
  })
}

function useEditorInput() {
  // Saved edits come back once the previews are on the page.
  React.useEffect(() => editor.restore(), [])

  React.useEffect(() => {
    let spaceDown = false
    // ⇧⌘V is pasted by the browser's paste event, which has no shift key.
    let inPlace = false

    // Window capture, so a selecting click never reaches canvas gestures.
    const onPointerDown = (e: PointerEvent) => {
      if (!editor.enabled || e.button !== 0 || spaceDown) return
      // Drawing tools (Annotate mode, the Text tool) take the press themselves.
      if (
        tools.mode !== "design" ||
        (tools.designTool !== "select" && tools.designTool !== "scale")
      )
        return
      // Clicks inside text being typed over place the caret.
      if (e.target instanceof Node && editor.editing?.contains(e.target)) return
      const el = hitElement(e)
      if (!el) {
        // The empty canvas: a click clears the selection, as Esc does, and
        // a drag draws a selection box (Shift adds to what's selected).
        // Canvas buttons, handles and the camera bar keep their presses.
        const t = e.target instanceof Element ? e.target : null
        if (
          t?.closest("[aria-roledescription=canvas]") &&
          !t.closest("button, [data-canvas-handle], [data-edit-ui]")
        ) {
          if (!e.shiftKey) editor.select(null)
          startMarquee(e)
        }
        return
      }
      e.preventDefault()
      e.stopPropagation()
      const sel = editor.live()
      // A press on the selection — one of several selected, or something
      // inside a selected group or reference — drags all of it; only a
      // click picks the one under the pointer.
      const onSelection =
        sel.includes(el) ||
        sel.some(
          (s) =>
            s.contains(el) &&
            s.matches(
              '[data-canvas-shape][data-kind="group"], [data-canvas-import]'
            )
        )
      // ⌥-drag drags out a copy, as in Figma; the originals stay put.
      if (e.altKey && !e.shiftKey) {
        altDrag(onSelection ? sel : [el], e)
        return
      }
      if (e.shiftKey) {
        editor.select(el, true)
        return
      }
      if (onSelection && sel.length > 1) {
        if (!startMove(sel, e, { onClick: () => editor.select(el) }))
          editor.select(el)
        return
      }
      const grab = (onSelection && sel[0]) || el
      if (!onSelection) editor.select(el)
      // Canvas-made elements move by dragging them; inside an auto layout
      // a drag reorders the stack instead, as in Figma.
      if (
        grab.parentElement?.hasAttribute("data-auto") &&
        !entityOf(grab)?.rec.abs
      ) {
        void holdOpen(untilReleased)
        reorderByDrag(grab, e)
      } else if (
        startMove([grab], e, {
          onClick: () => grab !== el && editor.select(el),
        })
      )
        copyWhenAltPressed(grab)
      else {
        if (grab !== el) editor.select(el)
        // Not made here: a pull on it says why, or lifts a copy out.
        startCardDrag(grab, e, () => altDrag([grab], e))
      }
    }
    const onPointerMove = (e: PointerEvent) => {
      if (!editor.enabled || e.buttons) return
      editor.hover(hitElement(e))
    }
    const onKeyDown = (e: KeyboardEvent) => {
      // The right-click menu has the keys while it's open: Esc closes it.
      if (arrangeMenu.get()) return
      if (isTextEntry(e.target)) return
      const mod = e.metaKey || e.ctrlKey
      inPlace = mod && e.shiftKey && !e.altKey && e.code === "KeyV"
      // Delete and Esc do nothing in a closed dropdown, so they still reach the
      // canvas when the panel kept focus after a pick.
      const passes =
        ["Backspace", "Delete", "Escape"].includes(e.key) &&
        e.target instanceof HTMLElement &&
        e.target.matches("[role=combobox]")
      if (!editor.enabled || !mod) {
        if (isControl(e.target) && !passes) return
        if (e.key === " ") spaceDown = true
      }
      if (e.key === "Alt") {
        // ⌥ measures while editing; keep Windows from focusing the menu bar.
        if (editor.enabled) e.preventDefault()
        tools.setMeasuring(true)
        return
      }
      const plain = !mod && !e.altKey && !e.shiftKey
      const toggles: Record<string, () => void> = {
        e: () => editor.setEnabled(!editor.enabled),
        x: tools.toggleXray,
      }
      // Rulers are ⇧R, as in Figma; R draws a rectangle.
      const toggle =
        (plain && toggles[e.key.toLowerCase()]) ||
        (e.shiftKey && !mod && !e.altKey && e.code === "KeyG"
          ? tools.toggleGrids
          : null) ||
        (e.shiftKey && !mod && !e.altKey && e.key.toLowerCase() === "r"
          ? tools.toggleRulers
          : null)
      if (toggle) {
        toggle()
        e.preventDefault()
        return
      }
      // ⌘K or ⌘/ opens Quick actions, in Preview too.
      if (
        mod &&
        !e.shiftKey &&
        !e.altKey &&
        (e.code === "KeyK" || e.code === "Slash")
      ) {
        quickActions.toggle()
        e.preventDefault()
        e.stopImmediatePropagation()
        return
      }
      // The view, in Preview too: + and − zoom, ⇧1 fits everything, ⇧2 the
      // selection, ⇧0 is 100% — Figma's keys — and ? lists the shortcuts.
      if (!mod && !e.altKey) {
        const view = canvasView()
        const zoom: (() => void) | undefined =
          e.key === "+" || e.key === "="
            ? () => view?.zoomBy(1.2)
            : e.key === "-" || e.key === "_"
              ? () => view?.zoomBy(1 / 1.2)
              : e.shiftKey && e.code === "Digit1"
                ? () => view?.fitAll()
                : e.shiftKey && e.code === "Digit0"
                  ? () => view?.zoomTo(1)
                  : e.shiftKey && e.code === "Digit2"
                    ? () => {
                        const r = selectionBox()
                        if (r) view?.fitRect(r)
                      }
                    : e.key === "?" ||
                        (e.shiftKey && (e.code === "Slash" || e.key === "/"))
                      ? shortcuts.open
                      : undefined
        if (zoom) {
          zoom()
          e.preventDefault()
          e.stopImmediatePropagation()
          return
        }
      }
      if (!editor.enabled) return
      const arrow = (
        {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        } as Record<string, [number, number]>
      )[e.key]
      let handled = true
      if (mod && e.key.toLowerCase() === "z") {
        // A burst of arrow keys is still building its step: close it first.
        flushNudge()
        if (e.shiftKey) editor.redo()
        else editor.undo()
      } else if (arrow && !mod && !e.altKey) {
        // Arrows nudge what's selected by 1, or 10 with Shift; with nothing
        // that can move selected they pan the canvas, as before.
        const by = e.shiftKey ? 10 : 1
        handled = nudgeSelection(arrow[0] * by, arrow[1] * by)
      } else if (!mod && e.shiftKey && !e.altKey && e.code === "KeyI") {
        // ⇧I opens the Assets tab: the design system's components.
        tools.setLeftPanel("assets")
      } else if (mod && !e.shiftKey && !e.altKey && e.code === "KeyF") {
        // ⌘F searches the layers (not the browser's find).
        tools.setLeftPanel("layers")
        setTimeout(() =>
          document
            .querySelector<HTMLInputElement>("[data-layers-search]")
            ?.focus()
        )
      } else if (mod && e.shiftKey && !e.altKey && e.code === "KeyC") {
        // ⇧⌘C copies the layer as a PNG (not the browser's element picker).
        const target = exportTarget()
        if (target) void copyAsPng(target)
      } else if (mod && e.altKey && !e.shiftKey && e.code === "KeyC") {
        // ⌥⌘C / ⌥⌘V copy and paste properties — the look, not the layer.
        copyProperties()
      } else if (mod && e.altKey && !e.shiftKey && e.code === "KeyV") {
        pasteProperties()
      } else if (mod && !e.shiftKey && !e.altKey && e.code === "KeyA") {
        selectAllPlaced()
      } else if (mod && e.shiftKey && !e.altKey && e.code === "KeyL") {
        toggleLocked()
      } else if (mod && e.shiftKey && !e.altKey && e.code === "KeyH") {
        toggleHidden()
      } else if (
        e.altKey &&
        !e.metaKey &&
        !e.shiftKey &&
        ALIGN_KEYS[e.code] &&
        (!e.ctrlKey || e.code === "KeyH" || e.code === "KeyV")
      ) {
        // ⌥A / ⌥D / ⌥H / ⌥V / ⌥W / ⌥S align; ⌃⌥H / ⌃⌥V distribute.
        if (e.ctrlKey) distributeSelection(e.code === "KeyH" ? "x" : "y")
        else alignSelection(ALIGN_KEYS[e.code]!)
      } else if (e.key === "Escape" && editor.selected.length)
        editor.select(null)
      else if (
        (e.key === "Backspace" || e.key === "Delete") &&
        editor.selected.some(
          (el) =>
            el.hasAttribute("data-canvas-text") ||
            el.hasAttribute("data-canvas-image") ||
            el.hasAttribute("data-canvas-import") ||
            el.hasAttribute("data-canvas-component") ||
            el.hasAttribute("data-canvas-shape")
        )
      ) {
        deleteSelection()
      } else if (mod && !e.shiftKey && !e.altKey && e.code === "KeyD") {
        // ⌘D duplicates, as in Figma (not the browser's bookmark).
        void duplicateSelection()
      } else if (mod && e.code === "KeyG") {
        // ⌘G group, ⌥⌘G frame, ⇧⌘G ungroup — Figma's keys (by key position,
        // since ⌥ changes the letter on a Mac).
        if (e.shiftKey) ungroupSelection()
        else wrapSelection(e.altKey ? "frame" : "group")
      } else if (!mod && e.shiftKey && e.code === "KeyA") {
        if (e.altKey) removeAutoLayout()
        else wrapSelection("auto")
      } else if (!mod && !e.altKey && e.code === "BracketRight") {
        restack("front")
      } else if (!mod && !e.altKey && e.code === "BracketLeft") {
        restack("back")
      } else if (
        plain &&
        /^Digit\d$/.test(e.code) &&
        tools.mode === "design" &&
        editor.selected.length
      ) {
        // 1–9 set opacity to 10–90 %, 0 to 100 %, as in Figma.
        const n = Number(e.code.slice(5))
        setOpacity(n === 0 ? 1 : n / 10)
      } else if (
        e.key === "Tab" &&
        !mod &&
        !e.altKey &&
        editor.selected.length &&
        // Only from the canvas: in a panel, Tab moves focus as usual.
        (e.target === document.body ||
          (e.target instanceof Element &&
            !!e.target.closest("[aria-roledescription=canvas]"))) &&
        selectSibling(e.shiftKey ? -1 : 1)
      ) {
        // Tab walks the layers beside the selection; focus stays here.
      } else if (e.key === "Enter" && editor.selected.length) {
        editor.selectRelative(e.shiftKey ? "parent" : "child")
      } else handled = false
      if (handled) {
        e.preventDefault()
        e.stopImmediatePropagation()
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === " ") spaceDown = false
      if (e.key === "Alt") tools.setMeasuring(false)
    }
    const onBlur = () => {
      spaceDown = false
      tools.setMeasuring(false)
    }

    // ⌘C / ⌘V: the copy is kept here; the system clipboard gets a marker, so
    // a later copy elsewhere (a Figma frame, an image) pastes as itself.
    const onCopy = (e: ClipboardEvent) => {
      if (!editor.enabled || isTextEntry(e.target) || editor.editing) return
      if (window.getSelection()?.toString()) return
      const marker = copySelection()
      if (!marker || !e.clipboardData) return
      e.clipboardData.setData("text/plain", marker)
      e.preventDefault()
    }
    const onPaste = (e: ClipboardEvent) => {
      if (!editor.enabled || isTextEntry(e.target)) return
      const text = e.clipboardData?.getData("text/plain") ?? ""
      if (!isCanvasCopy(text)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      void (inPlace ? pasteInPlace(text) : pasteCopy(text))
    }

    // Right-click: Figma's menu for what's under the pointer (selected first).
    const onContextMenu = (e: MouseEvent) => {
      if (!editor.enabled || tools.mode !== "design") return
      const el = hitElement(e)
      if (!el) {
        // The empty canvas: the same menu, for Paste here.
        const t = e.target instanceof Element ? e.target : null
        if (
          !t?.closest("[aria-roledescription=canvas]") ||
          t.closest("button, [data-edit-ui], [data-canvas-handle]")
        )
          return
        e.preventDefault()
        editor.select(null)
        arrangeMenu.open(e.clientX, e.clientY)
        return
      }
      e.preventDefault()
      if (!editor.live().includes(el)) editor.select(el)
      arrangeMenu.open(e.clientX, e.clientY)
    }

    // Double-click types over the text of the element under the pointer.
    const onDoubleClick = (e: MouseEvent) => {
      if (!editor.enabled || editor.editing) return
      const el = hitElement(e)
      if (!el) return
      e.preventDefault()
      editor.select(el)
      startTextEdit(el)
    }

    window.addEventListener("pointerdown", onPointerDown, { capture: true })
    window.addEventListener("dblclick", onDoubleClick, { capture: true })
    window.addEventListener("contextmenu", onContextMenu, { capture: true })
    window.addEventListener("copy", onCopy, { capture: true })
    window.addEventListener("paste", onPaste, { capture: true })
    window.addEventListener("pointermove", onPointerMove, { capture: true })
    window.addEventListener("keydown", onKeyDown, { capture: true })
    window.addEventListener("keyup", onKeyUp)
    window.addEventListener("blur", onBlur)
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, {
        capture: true,
      })
      window.removeEventListener("pointermove", onPointerMove, {
        capture: true,
      })
      window.removeEventListener("dblclick", onDoubleClick, { capture: true })
      window.removeEventListener("contextmenu", onContextMenu, {
        capture: true,
      })
      window.removeEventListener("copy", onCopy, { capture: true })
      window.removeEventListener("paste", onPaste, { capture: true })
      window.removeEventListener("keydown", onKeyDown, { capture: true })
      window.removeEventListener("keyup", onKeyUp)
      window.removeEventListener("blur", onBlur)
    }
  }, [])
}

type Box = {
  key: string
  kind: "hover" | "selected" | "peer" | "all"
  x: number
  y: number
  w: number
  h: number
  label?: string
  /** "120 × 48", under the selection, as Figma shows it. */
  size?: string
}

/**
 * Outlines drawn in screen space, so they stay 1–2px at any zoom. Positions
 * follow the camera with one read per animation frame while edit mode is on.
 */
export function SelectionOverlay() {
  const boxes =
    useFrameValue(() => {
      const next: Box[] = []
      const rect = (
        el: Element,
        kind: Box["kind"],
        key: string,
        label?: string
      ) => {
        if (!inView(el)) return
        const r = el.getBoundingClientRect()
        next.push({ key, kind, x: r.x, y: r.y, w: r.width, h: r.height, label })
      }
      // In canvas px, whatever the zoom.
      const z = readCamera().z
      const sizeOf = (w: number, h: number) =>
        `${Math.round(w / z)} × ${Math.round(h / z)}`
      const selected = editor.live()
      selected.forEach((el, i) => {
        rect(
          el,
          "selected",
          `s${i}`,
          i === 0
            ? el.hasAttribute("data-canvas-component")
              ? `${el.getAttribute("data-layer")} · component`
              : layerLabel(el) ||
                `${el.tagName.toLowerCase()} · ${shortSrc(srcOf(el))}`
            : undefined
        )
        peersOf(el)
          .filter((p) => p !== el && !selected.includes(p))
          .forEach((p, j) => rect(p, "peer", `p${i}-${j}`))
      })
      // The size sits under one selected element; several get a box
      // around them all, with its size.
      const drawn = next.filter((b) => b.kind === "selected")
      const one = drawn.length === 1 ? drawn[0] : undefined
      if (one) one.size = sizeOf(one.w, one.h)
      else if (drawn.length > 1) {
        const x = Math.min(...drawn.map((b) => b.x))
        const y = Math.min(...drawn.map((b) => b.y))
        const w = Math.max(...drawn.map((b) => b.x + b.w)) - x
        const h = Math.max(...drawn.map((b) => b.y + b.h)) - y
        next.push({ key: "all", kind: "all", x, y, w, h, size: sizeOf(w, h) })
      }
      const h = editor.hovered
      if (h?.isConnected && !selected.includes(h)) rect(h, "hover", "h")
      return next
    }) ?? []

  return (
    <div className="pointer-events-none fixed inset-0 z-[45]" aria-hidden>
      {boxes.map((b) => (
        <div
          key={b.key}
          className={
            b.kind === "selected"
              ? "absolute outline-2 outline-offset-1 outline-foreground ring-1 ring-background"
              : b.kind === "all"
                ? "absolute outline-1 outline-foreground"
                : b.kind === "peer"
                  ? "absolute outline-1 outline-foreground outline-dashed"
                  : "absolute outline-1 outline-foreground/60"
          }
          style={{ left: b.x, top: b.y, width: b.w, height: b.h }}
        >
          {b.label && (
            <span className="text-xs font-medium absolute -top-5 left-0 rounded-sm bg-foreground px-1 whitespace-nowrap text-background">
              {b.label}
            </span>
          )}
          {b.size && (
            <span className="text-xs font-medium absolute top-full left-1/2 mt-1.5 -translate-x-1/2 rounded-sm bg-foreground px-1 whitespace-nowrap text-background tabular-nums">
              {b.size}
            </span>
          )}
        </div>
      ))}
    </div>
  )
}

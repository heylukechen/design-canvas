"use client"

import * as React from "react"
import { createPortal } from "react-dom"

import { Badge } from "@/components/ui/badge"
import { PenTool } from "lucide-react"

import { UNTAGGED } from "../boundary"
import { editor } from "./editor-store"
import { placedImport } from "./entities"
import {
  type DomImport,
  FIGMA_READER,
  forgetFigmaRaw,
  imports,
  importSrc,
  loadFigmaRaw,
  MAX_SNAPSHOT,
  newImportId,
  parseFigmaUrl,
  sanitizeSnapshot,
  saveFigmaRaw,
} from "./imports-store"
import {
  hostOf,
  isLoose,
  placeStyle,
  stateAttrs,
  usePlacedLayer,
} from "./nesting"
import { onFrameRemoved } from "./shapes-store"
import { readCamera } from "./tools-store"
import { notify } from "./notice"

/**
 * Reference cards for things brought in from elsewhere: Figma frames pasted
 * as links (⌘V a figma.com link on the canvas) or decoded from the clipboard,
 * and copies of a card's own elements (⌘C /
 * ⌘V, ⌥-drag). A reference behaves like any canvas-made element: a click
 * selects it, a drag moves it, it goes into frames, groups and auto layouts,
 * and Backspace deletes it. As with a frame in Figma, once it's selected a
 * click goes inside: every tagged element in it can be selected, restyled
 * and retyped like a card's. The export maps those edits to the real source
 * lines and asks Claude to rebuild each reference as a live card.
 */

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable || t.matches("input, textarea, select"))

const elementOf = (id: string) =>
  document.querySelector<HTMLElement>(
    `[data-canvas-import="${CSS.escape(id)}"]`
  )

/** Forget a reference's edits (its own and its elements') and remove it. */
function dropImport(id: string, el: HTMLElement | null) {
  for (const src of new Set(
    [...(el?.querySelectorAll("[data-src]") ?? [])].map(
      (n) => n.getAttribute("data-src") ?? ""
    )
  ))
    editor.forget(src)
  editor.forget(importSrc(id))
  forgetFigmaRaw(id)
  imports.remove(id)
}

// A frame's references go with it.
onFrameRemoved((parent) => {
  for (const r of imports.list.filter((r) => r.parent === parent))
    dropImport(r.id, elementOf(r.id))
})

export function removeImport(el: HTMLElement) {
  const id = el.getAttribute("data-canvas-import")
  if (!id) return false
  editor.select(null)
  dropImport(id, el)
  return true
}

/** Canvas px to the right of every card, where new reference cards go. */
function freeColumn() {
  const cam = readCamera()
  let right = 0
  for (const el of document.querySelectorAll<HTMLElement>(
    "[data-canvas-item]"
  )) {
    const r = el.getBoundingClientRect()
    right = Math.max(right, (r.right - cam.x) / cam.z)
  }
  return right + 120
}

export function CanvasImportsLayer() {
  React.useSyncExternalStore(imports.subscribe, imports.getVersion, () => 0)
  // References render into their frame or card, which mount alongside.
  usePlacedLayer()

  // Place new references in a column right of the cards, one under another.
  React.useEffect(() => {
    const fresh = imports.list.filter(
      (t) => t.x === undefined || t.y === undefined
    )
    if (!fresh.length) return
    const x = freeColumn()
    let y = Math.max(
      0,
      ...imports.list
        .filter((t) => t.x !== undefined && Math.abs((t.x ?? 0) - x) < 40)
        .map((t) => (t.y ?? 0) + (t.kind === "dom" ? t.h : 200) + 80)
    )
    const placements = new Map<string, { x: number; y: number }>()
    for (const t of fresh) {
      placements.set(t.id, { x, y })
      y += (t.kind === "dom" ? t.h : 200) + 80
    }
    imports.place(placements)
  })

  React.useEffect(() => {
    void rebuildOldFigma()
  }, [])

  // ⌘V a Figma link on the canvas to bring the frame in.
  React.useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target)) return
      // A frame copied in Figma: rebuilt as editable layers.
      const html = e.clipboardData?.getData("text/html") ?? ""
      if (html.includes("<!--(figma)")) {
        e.preventDefault()
        e.stopImmediatePropagation()
        void pasteFigma(html)
        return
      }
      const parsed = parseFigmaUrl(e.clipboardData?.getData("text/plain") ?? "")
      if (!parsed) return
      e.preventDefault()
      // Placed like sent elements: in the free column right of the cards.
      imports.add({
        id: newImportId(),
        at: Date.now(),
        kind: "figma",
        ...parsed,
      })
    }
    // Capture, so a Figma paste never reaches the image paste as well.
    window.addEventListener("paste", onPaste, { capture: true })
    return () => window.removeEventListener("paste", onPaste, { capture: true })
  }, [])

  return (
    <>
      {imports.list.map((r) => {
        const t = placedImport(r)
        const target = t && hostOf(t)
        if (!t || !target) return null
        const el = (
          <div
            data-src={importSrc(t.id)}
            data-layer={t.kind === "dom" ? "Snapshot" : "Figma frame"}
            data-canvas-import={t.id}
            {...stateAttrs(t)}
            aria-label={
              t.kind === "dom" ? `${t.layer} from ${t.route}` : t.name
            }
            className="absolute z-[1] [&_*]:pointer-events-none"
            style={placeStyle(t)}
          >
            {/* What it is, above it and out of its box — as a frame's name
                in Figma — so references pack tightly in a frame or stack,
                where the name is left to Layers. */}
            {!t.parent && (
              <div className="text-xs absolute bottom-full left-0 mb-1.5 flex w-max max-w-[480px] items-center gap-1.5 text-muted-foreground">
                <Badge {...UNTAGGED} variant="secondary">
                  Reference
                </Badge>
                <span className="truncate">
                  {t.kind === "dom"
                    ? `${t.layer} from ${t.route}`
                    : `Figma · ${t.name} — ask Claude to make it live`}
                </span>
              </div>
            )}
            <div style={t.zoom ? { zoom: t.zoom } : undefined}>
              {t.kind === "dom" ? (
                <Snapshot html={t.html} w={t.w} h={t.h} />
              ) : (
                <div className="flex h-[200px] w-[360px] flex-col justify-between rounded-lg border border-dashed border-border bg-card p-4 text-foreground">
                  <div className="flex items-center gap-2">
                    <PenTool
                      className="size-5 text-muted-foreground"
                      aria-hidden
                    />
                    <span className="text-base font-medium truncate">
                      {t.name}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    A Figma frame to rebuild here with design-system components.
                    Ask Claude to bring it in — the export lists it too.
                  </p>
                  <span className="text-xs truncate text-muted-foreground">
                    {t.url}
                  </span>
                </div>
              )}
            </div>
          </div>
        )
        // Loose references sit in the world, marked so the editor hits them.
        return createPortal(
          isLoose(t) ? <div data-canvas-free="">{el}</div> : el,
          target,
          t.id
        )
      })}
    </>
  )
}

/**
 * A sent element's markup. The HTML object is kept between renders: React
 * re-sets innerHTML whenever it gets a new one, which would wipe the edits
 * the editor makes on these elements.
 */
const Snapshot = React.memo(function Snapshot({
  html,
  w,
  h,
}: {
  html: string
  w: number
  h: number
}) {
  // Captured from this app and cleaned twice (imports-store).
  const inner = React.useMemo(
    () => ({ __html: sanitizeSnapshot(html) }),
    [html]
  )
  const ref = React.useRef<HTMLDivElement>(null)
  // Saved style edits come back on a reference that mounts after the editor's.
  React.useLayoutEffect(() => {
    if (ref.current) editor.reapply(ref.current)
  }, [inner])
  return (
    <div
      ref={ref}
      className="w-fit overflow-hidden rounded-lg outline-1 outline-border outline-dashed"
      // At least its captured size; it grows with edits rather than clipping them.
      style={{ minWidth: w, minHeight: h }}
      dangerouslySetInnerHTML={inner}
    />
  )
})

/** Decode a Figma clipboard and add its layers as a reference to edit. */
async function pasteFigma(html: string) {
  const id = newImportId()
  try {
    // Loaded on first use: the decoder and its packages are only for this.
    const { decodeFigmaClipboard, figmaToHtml } = await import("./figma-paste")
    const decoded = decodeFigmaClipboard(html)
    const built = decoded && figmaToHtml(decoded, id)
    if (!built) throw new Error("No layers in the Figma clipboard")
    if (built.html.length > MAX_SNAPSHOT) {
      throw new Error("Too many layers — copy a smaller frame")
    }
    saveFigmaRaw(id, html)
    imports.add({
      reader: FIGMA_READER,
      id,
      at: Date.now(),
      kind: "dom",
      route: "Figma",
      src: `figma/${built.name.replace(/[^\w-]+/g, "-").slice(0, 40) || "frame"}.tsx:1:1`,
      layer: built.name,
      text: built.text,
      w: built.w,
      h: built.h,
      html: built.html,
      ...(built.fileKey ? { fileKey: built.fileKey } : {}),
    })
  } catch (err) {
    notify(
      `Couldn't read that Figma copy: ${err instanceof Error ? err.message : err}. ` +
        "Try copying the frame again, or paste its link (Copy link to selection) instead."
    )
  }
}

/**
 * Frames pasted with an older Figma reader, rebuilt from their saved
 * clipboard so they pick up what it reads now. Edits stay keyed to each
 * layer's tag, which counts layers in the same order.
 */
async function rebuildOldFigma() {
  const old = imports.list.filter(
    (t): t is DomImport =>
      t.kind === "dom" &&
      t.route === "Figma" &&
      (t.reader ?? 1) < FIGMA_READER &&
      !!loadFigmaRaw(t.id)
  )
  if (!old.length) return
  const { decodeFigmaClipboard, figmaToHtml } = await import("./figma-paste")
  for (const t of old) {
    try {
      const decoded = decodeFigmaClipboard(loadFigmaRaw(t.id) ?? "")
      const built = decoded && figmaToHtml(decoded, t.id)
      if (!built || built.html.length > MAX_SNAPSHOT) continue
      imports.rebuild(t.id, {
        html: built.html,
        text: built.text,
        w: built.w,
        h: built.h,
        reader: FIGMA_READER,
      })
    } catch {
      // Keep the frame as it was.
    }
  }
}

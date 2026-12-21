// Copy, paste and duplicate on the canvas, as in Figma: ⌘C / ⌘V, ⌘D, and
// ⌥-drag to drag out a copy. Canvas-made elements (shapes, texts, images,
// with everything inside a frame or group) copy as themselves, style edits
// included; references copy as references; and a card's own element, which
// comes from code, copies as a reference snapshot of it, to
// change freely beside the card.
//
// The copy lives here, in memory; ⌘C also puts a marker on the system
// clipboard, so ⌘V pastes it only while nothing else has been copied since
// (a Figma frame or an image copied later pastes as those instead).

import { entityOf } from "./arrange"
import { placedImport } from "./entities"
import { dropTarget, whenMounted } from "./nesting"
import { holdOpen } from "./placed-history"
import {
  type CanvasImport,
  imports,
  importSrc,
  newImportId,
} from "./imports-store"
import { type CanvasShape, shapes, shapeSrc } from "./shapes-store"
import {
  type CanvasComponent,
  components,
  componentSrc,
} from "./components-store"
import { type CanvasText, texts, textSrc } from "./texts-store"
import { pickOf } from "./snapshot"
import { editor, type ChangeRecord } from "./editor-store"
import { imageSrc, images, type CanvasImage } from "./images-store"
import { ownText } from "./own-text"
import { readCamera } from "./tools-store"

type Copied<T> = { rec: T; edits: ChangeRecord[] }
type Clip = {
  shapes: Copied<CanvasShape>[]
  texts: Copied<CanvasText>[]
  images: Copied<CanvasImage>[]
  refs: Copied<CanvasImport>[]
  comps: Copied<CanvasComponent>[]
}

let clip: Clip | null = null
let mark = ""
const MARK = "design-canvas-copy:"
/** Each paste of the same copy lands a little further along, as in Figma. */
let pastes = 0
const STEP = 16

/** Whether a pasted text is our marker (the rest is ours to check). */
export const isCanvasCopy = (text: string) => text.startsWith(MARK)

const isEmpty = (c: Clip) =>
  !c.shapes.length &&
  !c.texts.length &&
  !c.images.length &&
  !c.refs.length &&
  !c.comps.length

/** The selection and everything inside its frames, as plain records. */
function collect(els: HTMLElement[]): Clip | null {
  const out: Clip = { shapes: [], texts: [], images: [], refs: [], comps: [] }
  const seen = new Set<string>()
  const addTree = (el: HTMLElement) => {
    const e = entityOf(el)
    if (!e || seen.has(e.rec.id)) return
    seen.add(e.rec.id)
    if (e.store === "shape") {
      const s = e.rec as CanvasShape
      out.shapes.push({ rec: { ...s }, edits: editor.editsOf(shapeSrc(s.id)) })
      // What's inside goes with it.
      for (const child of e.el.querySelectorAll<HTMLElement>(
        "[data-canvas-shape], [data-canvas-text], [data-canvas-image], [data-canvas-import], [data-canvas-component]"
      ))
        if (child.parentElement?.closest("[data-canvas-shape]") === e.el)
          addTree(child)
    } else if (e.store === "text") {
      const t = e.rec as CanvasText
      // The words as shown now (typed-over text is an edit, not in the store).
      out.texts.push({
        rec: { ...t, text: ownText(e.el) || t.text },
        edits: editor.editsOf(textSrc(t.id)),
      })
    } else if (e.store === "image") {
      const i = e.rec as CanvasImage
      out.images.push({ rec: { ...i }, edits: editor.editsOf(imageSrc(i.id)) })
    } else if (e.store === "component") {
      const comp = e.rec as CanvasComponent
      out.comps.push({
        rec: { ...comp, props: { ...comp.props } },
        edits: editor.editsOf(componentSrc(comp.id)),
      })
    } else {
      const ref = imports.get(e.rec.id)
      if (ref)
        out.refs.push({
          rec: { ...ref },
          edits: editor.editsOf(importSrc(ref.id)),
        })
    }
  }
  const cam = readCamera()
  for (const el of els) {
    if (entityOf(el)) {
      addTree(el)
      continue
    }
    // A card's own element: a snapshot of it, exactly where it is now.
    if (el.closest("[data-canvas-item]") && el.hasAttribute("data-src")) {
      const r = el.getBoundingClientRect()
      out.refs.push({
        rec: {
          ...pickOf(el),
          x: (r.left - cam.x) / cam.z,
          y: (r.top - cam.y) / cam.z,
        },
        edits: [],
      })
    }
  }
  return isEmpty(out) ? null : out
}

/**
 * Put a copy on the canvas: in a selected frame when there is one, or where
 * the originals are, `offset` px along. Resolves with the pasted elements.
 */
function place(c: Clip, offset: number, at?: Point): Promise<HTMLElement[]> {
  // One undo step for the whole paste, images included.
  return holdOpen(() => placeNow(c, offset, at))
}

/** A screen point: a paste with one lands its top-left there. */
type Point = { clientX: number; clientY: number }

async function placeNow(
  c: Clip,
  offset: number,
  at?: Point
): Promise<HTMLElement[]> {
  const ids = new Map<string, string>()
  const copied = new Set(c.shapes.map((s) => s.rec.id))
  const isRoot = (r: { parent?: string }) => !r.parent || !copied.has(r.parent)

  // A frame or group selected now (and not itself copied) takes the paste.
  const sel = editor.live()
  const target =
    sel.length === 1
      ? (entityOf(sel[0]!)?.rec as CanvasShape | undefined)
      : undefined
  const into =
    !at &&
    target &&
    "kind" in target &&
    (target.kind === "frame" || target.kind === "group") &&
    !copied.has(target.id)
      ? target
      : null
  // References with a place, as the other records are.
  const refs = c.refs.flatMap((x) => {
    const rec = placedImport(x.rec)
    return rec ? [{ rec, edits: x.edits }] : []
  })
  const roots = [
    ...c.shapes,
    ...c.texts,
    ...c.images,
    ...refs,
    ...c.comps,
  ].filter((x) => isRoot(x.rec))
  const minX = Math.min(...roots.map((x) => x.rec.x))
  const minY = Math.min(...roots.map((x) => x.rec.y))
  const nextOrder = into
    ? Math.max(
        -1,
        ...[
          ...shapes.list,
          ...texts.list,
          ...images.list,
          ...imports.list,
          ...components.list,
        ]
          .filter((r) => r.parent === into.id)
          .map((r) => r.order ?? 0)
      ) + 1
    : 0
  // Pasting at a point: the frame, card or canvas under it takes the copy.
  const drop = at ? dropTarget(at.clientX, at.clientY) : null
  let k = 0
  const where = <
    T extends {
      item: string | null
      x: number
      y: number
      parent?: string
      order?: number
    },
  >(
    r: T
  ): Partial<T> => {
    if (!isRoot(r)) return { parent: ids.get(r.parent!) } as Partial<T>
    if (drop)
      return {
        item: drop.item,
        parent: drop.parent,
        x: drop.x + (r.x - minX),
        y: drop.y + (r.y - minY),
        order: drop.order !== undefined ? drop.order + k++ : undefined,
      } as Partial<T>
    if (into)
      return {
        item: into.item,
        parent: into.id,
        x: r.x - minX + STEP,
        y: r.y - minY + STEP,
        order: into.auto ? nextOrder + k++ : undefined,
      } as Partial<T>
    return { x: r.x + offset, y: r.y + offset } as Partial<T>
  }

  // Frames before what's inside them, so parents exist to point at.
  const depth = (s: CanvasShape): number => {
    const p = c.shapes.find((x) => x.rec.id === s.parent)
    return p ? 1 + depth(p.rec) : 0
  }
  const pasted: string[] = []
  for (const { rec, edits } of [...c.shapes].sort(
    (a, b) => depth(a.rec) - depth(b.rec)
  )) {
    // Inside a frame that couldn't be pasted (store full): skip it too.
    if (!isRoot(rec) && !ids.has(rec.parent!)) continue
    const { id, ...rest } = rec
    const nid = shapes.add({ ...rest, ...where(rec) } as Omit<
      CanvasShape,
      "id"
    >)
    if (!nid) continue
    ids.set(id, nid)
    editor.adoptEdits(edits, shapeSrc(nid))
    if (isRoot(rec)) pasted.push(nid)
  }
  for (const { rec, edits } of c.texts) {
    if (!isRoot(rec) && !ids.has(rec.parent!)) continue
    const { id, ...rest } = rec
    void id
    const nid = texts.add({ ...rest, ...where(rec) } as Omit<CanvasText, "id">)
    if (!nid) continue
    editor.adoptEdits(edits, textSrc(nid))
    if (isRoot(rec)) pasted.push(nid)
  }
  for (const { rec, edits } of c.comps) {
    if (!isRoot(rec) && !ids.has(rec.parent!)) continue
    const { id, ...rest } = rec
    void id
    const nid = components.add({ ...rest, ...where(rec) } as Omit<
      CanvasComponent,
      "id"
    >)
    if (!nid) continue
    editor.adoptEdits(edits, componentSrc(nid))
    if (isRoot(rec)) pasted.push(nid)
  }
  for (const { rec, edits } of c.images) {
    if (!isRoot(rec) && !ids.has(rec.parent!)) continue
    const nid = await images.copy(rec.id, where(rec))
    if (!nid) continue
    editor.adoptEdits(edits, imageSrc(nid))
    if (isRoot(rec)) pasted.push(nid)
  }
  for (const { rec, edits } of refs) {
    // Inside a frame that couldn't be pasted (store full): skip it too.
    if (!isRoot(rec) && !ids.has(rec.parent!)) continue
    const nid = newImportId()
    const html =
      rec.kind === "dom"
        ? rec.html
            .split(`canvas-import/${rec.id}/`)
            .join(`canvas-import/${nid}/`)
        : undefined
    const added = imports.add({
      ...rec,
      ...where(rec),
      id: nid,
      at: Date.now(),
      ...(html !== undefined ? { html } : {}),
    } as CanvasImport)
    if (!added) continue
    editor.adoptEdits(edits, importSrc(nid))
    if (isRoot(rec)) pasted.push(nid)
  }

  // Their saved edits go on as they mount (usePlacedLayer).
  return whenMounted(pasted)
}

const selectAll = (els: HTMLElement[]) => editor.setSelection(els)

/** ⌘C: remember the selection; returns the marker for the system clipboard. */
export function copySelection() {
  const c = collect(editor.live())
  if (!c) return null
  clip = c
  pastes = 0
  mark = MARK + Date.now()
  return mark
}

/** ⌘V with our marker on the clipboard: paste the copy. */
export async function pasteCopy(text: string) {
  if (!clip || text !== mark) return false
  pastes++
  selectAll(await place(clip, pastes * STEP))
  return true
}

/** ⇧⌘V: paste exactly where the copy was taken from. */
export async function pasteInPlace(text: string) {
  if (!clip || text !== mark) return false
  selectAll(await place(clip, 0))
  return true
}

/** Whether there's something to paste (the menu's Paste here). */
export const hasCopy = () => clip !== null

/** Paste here: the copy's top-left at a screen point. */
export async function pasteAt(clientX: number, clientY: number) {
  if (!clip) return false
  selectAll(await place(clip, 0, { clientX, clientY }))
  return true
}

/** ⌘D: a copy beside the selection, without touching the clipboard. */
export async function duplicateSelection() {
  const c = collect(editor.live())
  if (!c) return
  selectAll(await place(c, STEP))
}

/**
 * ⌥-drag: copies exactly where `els` are, for the drag to carry; the
 * originals stay put. Resolves with the copies (none when nothing copies).
 */
export async function copiesForDrag(els: HTMLElement[]) {
  const c = collect(els)
  if (!c) return []
  const copies = await place(c, 0)
  if (copies.length) selectAll(copies)
  return copies
}

/**
 * ⌥ pressed partway through a drag: what `el` was when the drag began, so
 * a copy can be left there. Taken at the start, before anything moves.
 */
export const takeCopy = (el: HTMLElement) => collect([el])

/** Leave that copy where the original started; resolves with its elements. */
export const leaveCopy = (c: Clip) => place(c, 0)

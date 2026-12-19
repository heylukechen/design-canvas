// Text elements made on the canvas with the Text tool — where each sits
// (card, frame or canvas), its first words and a fixed width when it was
// dragged out as a box. Its styles and retyped words are ordinary change
// records (editor-store), keyed on textSrc. canvas-texts.tsx renders them.

import { isId, isNum, readItem, readNest, type Nest } from "./nest"
import { PlacedStore } from "./placed-store"
import { CANVAS_KEYS } from "../storage-keys"

export type CanvasText = Nest & {
  id: string
  item: string | null
  x: number
  y: number
  text: string
  /** Fixed width from a drag, wrapping inside it; unset grows with the text. */
  w?: number
  /** Each line as a bullet or a numbered item; unset is plain text. */
  list?: "bullet" | "number"
}

/** The data-src a canvas text carries, so change records key on it. */
export const textSrc = (id: string) => `canvas-text/${id}.tsx:1:1`
export const isTextSrc = (src: string) => src.startsWith("canvas-text/")
export const textIdOf = (src: string) =>
  src.slice("canvas-text/".length).split(".")[0]

function read(v: unknown): CanvasText | null {
  const t = v as Record<string, unknown> | null
  if (!t || !isId(t.id)) return null
  const item = readItem(t.item)
  const nest = readNest(t)
  if (item === undefined || !nest) return null
  if (!isNum(t.x) || !isNum(t.y)) return null
  if (typeof t.text !== "string" || t.text.length > 500) return null
  if (t.w !== undefined && !(isNum(t.w) && t.w > 0)) return null
  if (t.list !== undefined && t.list !== "bullet" && t.list !== "number")
    return null
  return {
    ...nest,
    id: t.id,
    item,
    x: t.x,
    y: t.y,
    text: t.text,
    ...(t.w !== undefined ? { w: t.w as number } : {}),
    ...(t.list ? { list: t.list as "bullet" | "number" } : {}),
  }
}

export const texts = new PlacedStore<CanvasText>({
  key: CANVAS_KEYS.texts,
  version: 1,
  max: 200,
  read,
  noun: "texts",
})

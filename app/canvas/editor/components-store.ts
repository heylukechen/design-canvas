// Design-system components placed on the canvas from the Assets tab (library
// tsx): which one it is (`kind`, an id in the library), the props it was
// given, and where it sits (card, frame or canvas, as any placed element).
// Its look is the real component's; the panel changes `props`, so undo comes
// with the store. canvas-components.tsx renders them.

import { isId, isNum, readItem, readNest, type Nest } from "./nest"
import { PlacedStore } from "./placed-store"
import { CANVAS_KEYS } from "../storage-keys"

export type CanvasComponent = Nest & {
  id: string
  item: string | null
  x: number
  y: number
  /** A library entry's id: "button". Unknown ones still load (as a placeholder). */
  kind: string
  props: Record<string, string | boolean>
  /** A fixed width, when it was given one. */
  w?: number
}

/** The data-src a placed component carries. */
export const componentSrc = (id: string) => `canvas-component/${id}.tsx:1:1`

export const isComponentSrc = (src: string) =>
  src.startsWith("canvas-component/")

const MAX_PROPS = 20

/** A stored props object, checked: short names, short strings, booleans. */
export function readProps(v: unknown): CanvasComponent["props"] | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null
  const entries = Object.entries(v as Record<string, unknown>)
  if (entries.length > MAX_PROPS) return null
  const out: CanvasComponent["props"] = {}
  for (const [name, value] of entries) {
    if (!/^[a-zA-Z]{1,30}$/.test(name)) return null
    if (typeof value === "boolean") out[name] = value
    else if (typeof value === "string" && value.length <= 300) out[name] = value
    else return null
  }
  return out
}

function read(v: unknown): CanvasComponent | null {
  const t = v as Record<string, unknown> | null
  if (!t || !isId(t.id)) return null
  const item = readItem(t.item)
  const nest = readNest(t)
  const props = readProps(t.props)
  if (item === undefined || !nest || !props) return null
  if (!isNum(t.x) || !isNum(t.y)) return null
  if (typeof t.kind !== "string" || !/^[a-z0-9-]{1,40}$/.test(t.kind))
    return null
  if (t.w !== undefined && !(isNum(t.w) && t.w > 0)) return null
  return {
    ...nest,
    id: t.id,
    item,
    x: t.x,
    y: t.y,
    kind: t.kind,
    props,
    ...(t.w !== undefined ? { w: t.w as number } : {}),
  }
}

export const components = new PlacedStore<CanvasComponent>({
  key: CANVAS_KEYS.components,
  version: 1,
  max: 200,
  read,
  noun: "components",
})

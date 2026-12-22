// Saved canvas edits: change records only — source line, control, labels and
// the CSS each applies — under their own key, apart from the canvas layout.
// Everything read back is validated as plain data; nothing is evaluated, and
// only token-shaped CSS values and the editor's own properties are accepted.

import { CONTROLS } from "./controls"
import type { ChangeRecord } from "./editor-store"
import { IMAGE_SHADOWS } from "./images-store"
import { CANVAS_KEYS } from "../storage-keys"

const KEY = CANVAS_KEYS.edits
const VERSION = 1
const MAX_BYTES = 200_000
const MAX_RECORDS = 500

// The properties an edit may set: whatever the panel's controls produce
// (so a new control's CSS is kept on reload without listing it here), plus
// the image section's and size fields' own.
const PROPS = new Set([
  ...CONTROLS.flatMap((c) =>
    c.groups.flatMap((g) => g.items.flatMap((o) => Object.keys(c.css(o.id))))
  ),
  "width",
  "height",
  "opacity",
  "border-width",
  "border-style",
  "box-shadow",
  "background-size",
  "background-position",
])
const VALUE =
  /^(var\(--[\w-]+\)|#[0-9a-fA-F]{6}|-?\d+(\.\d+)?(px|em)?|normal|transparent|row|column|flex-start|flex-end|center|stretch|baseline|space-between|cover|contain|100% 100%|solid|none|top|bottom|left|right)$/
const SHADOWS = new Set<string>(Object.values(IMAGE_SHADOWS))
// Route folders included: app/(shop)/[id]/@modal/card.tsx:3:5.
const SRC = /^[\w./()[\]@+ -]+\.tsx:\d+:\d+$/
const WORD = /^[\w-]{1,40}$/
const LAYER = /^[A-Za-z_$][\w$.:-]{0,59}$/
const PROP_NAME = /^[a-z][A-Za-z0-9]{0,39}$/

const text = (v: unknown, max = 120) =>
  typeof v === "string" && v.length <= max ? v : null
const TEXT_MAX = 500

function readRecord(v: unknown): ChangeRecord | null {
  if (!v || typeof v !== "object") return null
  const r = v as Record<string, unknown>
  const src = text(r.src, 300)
  const control = text(r.control)
  const label = text(r.label)
  const tag = text(r.tag)
  const item = text(r.item)
  const from = text(r.from, TEXT_MAX)
  const to = text(r.to, TEXT_MAX)
  // The JSX tag at the line, kept when it looks like one; older saves lack it.
  const layer =
    typeof r.layer === "string" && LAYER.test(r.layer) ? { layer: r.layer } : {}
  if (
    !src ||
    !SRC.test(src) ||
    !control ||
    !WORD.test(control) ||
    !tag ||
    !WORD.test(tag)
  ) {
    return null
  }
  if (label === null || item === null || from === null || to === null)
    return null
  if (!r.props || typeof r.props !== "object") return null
  const props: Record<string, string> = {}
  for (const [prop, value] of Object.entries(r.props)) {
    if (
      !PROPS.has(prop) ||
      typeof value !== "string" ||
      !(VALUE.test(value) || SHADOWS.has(value))
    )
      return null
    props[prop] = value
  }
  // A prop edit on a component the code uses: its name and new value.
  if (r.prop !== undefined) {
    const p = r.prop as Record<string, unknown> | null
    const name = p && typeof p === "object" ? text(p.name, 40) : null
    const value = p?.value
    if (!name || !PROP_NAME.test(name) || r.text !== undefined) return null
    if (Object.keys(props).length) return null
    if (typeof value !== "boolean" && text(value, 300) === null) return null
    return {
      src,
      control,
      label,
      tag,
      ...layer,
      item,
      props,
      from,
      to,
      prop: { name, value: value as string | boolean },
    }
  }
  // A text edit carries its text and which of the line's elements it is.
  if (r.text !== undefined) {
    const newText = text(r.text, TEXT_MAX)
    const index = r.index
    if (!newText || Object.keys(props).length) return null
    if (
      typeof index !== "number" ||
      !Number.isInteger(index) ||
      index < 0 ||
      index > 999
    ) {
      return null
    }
    return {
      src,
      control,
      label,
      tag,
      ...layer,
      item,
      props,
      from,
      to,
      text: newText,
      index,
    }
  }
  if (!Object.keys(props).length) return null
  return { src, control, label, tag, ...layer, item, props, from, to }
}

function readList(v: unknown) {
  if (!Array.isArray(v)) return []
  return v
    .slice(0, MAX_RECORDS)
    .map(readRecord)
    .filter((r): r is ChangeRecord => r !== null)
}

export function loadEdits(key: string = KEY): {
  records: ChangeRecord[]
  stale: ChangeRecord[]
} {
  const empty = { records: [], stale: [] }
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw || raw.length > MAX_BYTES) return empty
    const doc = JSON.parse(raw) as Record<string, unknown>
    if (!doc || doc.v !== VERSION) return empty
    return { records: readList(doc.records), stale: readList(doc.stale) }
  } catch {
    return empty
  }
}

let timer: ReturnType<typeof setTimeout> | undefined
let pending: { key: string; doc: string } | null = null

function flush() {
  clearTimeout(timer)
  if (pending === null) return
  try {
    if (pending.doc.length <= MAX_BYTES)
      window.localStorage.setItem(pending.key, pending.doc)
  } catch {
    // Storage unavailable or full — edits stay live for this session.
  }
  pending = null
}

// A reload right after an edit still keeps it.
if (typeof window !== "undefined") window.addEventListener("pagehide", flush)

/** Debounced; a burst of undo/redo writes once. */
export function saveEdits(
  records: ChangeRecord[],
  stale: ChangeRecord[],
  key: string = KEY
) {
  // A different key mid-burst (switching between /canvas and a page) writes
  // the earlier one first rather than losing it.
  if (pending && pending.key !== key) flush()
  pending = { key, doc: JSON.stringify({ v: VERSION, records, stale }) }
  clearTimeout(timer)
  timer = setTimeout(flush, 300)
}

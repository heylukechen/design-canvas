// Canvas editor state, outside React so selecting and editing never rerender
// the previews. Edits are inline style properties on preview elements; every
// element rendered by the same source line (same data-src) changes together,
// the way an edit to that line would.
//
// Each edit is also a change record — source line, control, from → to and
// the CSS it applies — which undo/redo carries along with the DOM, the
// Changes list shows, export turns into instructions, and ./edits-storage
// saves so edits survive a reload.
//
// Text edits are the exception to "every element from the line": a line that
// renders several elements usually fills each from data (avatars, progress
// dots), so a text edit changes only the element typed in, named by its index
// among the line's elements.

import { CANVAS_KEYS } from "../storage-keys"
import { loadEdits, saveEdits } from "./edits-storage"
import {
  isInstance,
  previewProps,
  type PropValue,
  styleAllowed,
} from "./instances"
import { ownText, setOwnText } from "./own-text"

/**
 * Where the edits come from: the canvas previews (/canvas), or the app's own
 * pages, where an app puts the editor on them. Each has its own saved list. On a page,
 * an edit whose source line isn't on this page isn't stale — it belongs to
 * another route — so it waits for that route to render.
 */
export type EditMode = "canvas" | "page"

export type ChangeRecord = {
  /** data-src of the edited line: "app/…/file.tsx:line:col". */
  src: string
  /** Panel control, e.g. "fill" or "padding-x". One record per src + control. */
  control: string
  /** What the control is called in the panel, e.g. "Fill". */
  label: string
  /** Tag and canvas item of the first element seen, for the change list. */
  tag: string
  item: string
  /** The JSX tag at the source line (data-layer), when the tags gave one. */
  layer?: string
  /** The CSS this change applies; empty for a text edit. */
  props: Record<string, string>
  /** Text edits: the new text, and which of the line's elements it is. */
  text?: string
  index?: number
  /** Prop edits on a component the code uses: \`variant\` → "secondary". */
  prop?: { name: string; value: PropValue }
  /** Token (or "custom · value") before the first edit, and now. */
  from: string
  to: string
}

// Undo entries name the element by its source line and place among the
// line's elements, not by node: a placed element remounts when it's grouped
// or pasted, and the undo must still reach it.
type Entry = {
  src: string
  index: number
  prop: string
  before: string
  after: string
}
type TextEntry = { src: string; index: number; before: string; after: string }

/** The entry's element as it is on the page now, if it's there. */
const elementOfEntry = (e: { src: string; index: number }) =>
  bySrc(e.src)[e.index] as HTMLElement | undefined
type RecordStep = { key: string; before?: ChangeRecord; after?: ChangeRecord }
/** A change kept elsewhere (placed elements): how to take it back and redo it. */
export type Step = { undo: () => void; redo: () => void }
type Op = {
  entries: Entry[]
  texts: TextEntry[]
  records: RecordStep[]
  step?: Step
}

export type ChangeInput = {
  control: string
  label: string
  /** The token now in place on an element, before this edit. */
  from: (el: HTMLElement) => string
  to: string
}

export const srcOf = (el: Element) => el.getAttribute("data-src") ?? ""

/** A record's JSX tag, from the source tag's data-layer, when it has one. */
const layerOf = (el: Element): { layer?: string } => {
  const layer = el.getAttribute("data-layer")
  return layer ? { layer } : {}
}

/**
 * What a selected canvas-made component or shape is called — its layer name
 * ("Button", "Section 1", "Rectangle 2") — or null for anything else.
 */
export const layerLabel = (el: Element) =>
  el.hasAttribute("data-canvas-component") ||
  el.hasAttribute("data-canvas-shape")
    ? el.getAttribute("data-layer")
    : null

/** "app/canvas/previews/example-card.tsx:61:10" → "example-card.tsx:61" */
export const shortSrc = (src: string) => {
  // Text and images added on the canvas have no source line yet.
  if (src.startsWith("canvas-text/")) return "New text"
  if (src.startsWith("canvas-image/")) return "New image"
  if (src.startsWith("canvas-shape/")) return "New shape"
  if (src.startsWith("canvas-component/")) return "New component"
  if (/^canvas-import\/[^/]+\/figma\//.test(src)) return "Figma layer"
  // A reference itself (what's inside it keeps its own source line).
  if (/^canvas-import\/[^/]+\.tsx:/.test(src)) return "Reference"
  const [file = "", line = ""] = src.split(":")
  return `${file.split("/").pop()}:${line}`
}

/** A canvas-made element's line (canvas-text/…, canvas-shape/…, …), not code. */
const isPlacedSrc = (src: string) =>
  /^canvas-(text|shape|image|import|component)\//.test(src)

const bySrc = (src: string) =>
  Array.from(
    document.querySelectorAll<HTMLElement>(`[data-src="${CSS.escape(src)}"]`)
  )

export const peersOf = (el: Element) => bySrc(srcOf(el))

const keyOf = (r: { src: string; control: string }) => `${r.src}|${r.control}`

class EditorStore {
  /** Editing is on unless the canvas is in Preview, where cards take clicks. */
  enabled = true
  selected: HTMLElement[] = []
  hovered: HTMLElement | null = null
  /** The element whose text is being typed over, if any. */
  editing: HTMLElement | null = null
  private undoStack: Op[] = []
  private redoStack: Op[] = []
  /** Inline value of every edited property before the first edit. */
  private originals = new Map<HTMLElement, Map<string, string>>()
  /** Own text of every text-edited element before the first edit. */
  private textOriginals = new Map<HTMLElement, string>()
  private records = new Map<string, ChangeRecord>()
  /** Saved edits whose source line no longer renders (the code moved on). */
  stale: ChangeRecord[] = []
  private restored = false
  mode: EditMode = "canvas"
  private version = 0
  private listeners = new Set<() => void>()

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  getVersion = () => this.version
  private emit(changed = false) {
    this.version++
    if (changed)
      saveEdits([...this.records.values()], this.stale, this.storageKey())
    this.listeners.forEach((fn) => fn())
  }

  private storageKey() {
    return this.mode === "page" ? CANVAS_KEYS.pageEdits : CANVAS_KEYS.edits
  }

  /**
   * Re-apply saved edits once the previews (or the page) have rendered.
   * Switching mode (a page, then /canvas) starts over from that mode's list.
   */
  restore(mode: EditMode = "canvas") {
    if (this.restored && mode === this.mode) return
    if (this.restored) this.reset()
    this.restored = true
    this.mode = mode
    const { records, stale } = loadEdits(this.storageKey())
    this.stale = stale
    for (const r of records) {
      const els = bySrc(r.src)
      // Canvas-made elements may mount later (inside a frame, say): their
      // edits wait, and usePlacedLayer applies them when they do. So do
      // edits on another page's lines in page mode (see reapply).
      if (!els.length && (isPlacedSrc(r.src) || mode === "page")) {
        this.records.set(keyOf(r), r)
        continue
      }
      if (r.prop) {
        if (els.length) this.records.set(keyOf(r), r)
        else this.stale.push(r)
        continue
      }
      if (r.text !== undefined) {
        const el = els[r.index ?? 0]
        if (!el || !ownText(el)) {
          this.stale.push(r)
          continue
        }
        if (!this.textOriginals.has(el)) this.textOriginals.set(el, ownText(el))
        setOwnText(el, r.text)
        this.records.set(keyOf(r), r)
        continue
      }
      if (!els.length) {
        this.stale.push(r)
        continue
      }
      for (const el of els) {
        for (const [prop, value] of Object.entries(r.props)) {
          this.remember(el, prop)
          el.style.setProperty(prop, value)
        }
      }
      this.records.set(keyOf(r), r)
    }
    for (const src of this.propSources()) this.showProps(src)
    this.emit(this.stale.length > 0)
  }

  /** Source lines with prop edits. */
  private propSources() {
    return new Set(
      [...this.records.values()].filter((r) => r.prop).map((r) => r.src)
    )
  }

  /** Preview a line's prop edits on each element it renders. */
  private showProps(src: string) {
    const overrides = Object.fromEntries(
      [...this.records.values()]
        .filter((r) => r.src === src && r.prop)
        .map((r) => [r.prop!.name, r.prop!.value])
    )
    for (const el of bySrc(src)) previewProps(el, overrides)
  }

  /** Forget everything in memory (not what's saved): the other mode's edits. */
  private reset() {
    this.selected = []
    this.hovered = null
    this.editing = null
    this.undoStack = []
    this.redoStack = []
    this.originals = new Map()
    this.textOriginals = new Map()
    this.records = new Map()
    this.stale = []
  }

  setEnabled(on: boolean) {
    this.enabled = on
    if (!on) {
      this.selected = []
      this.hovered = null
    }
    this.emit()
  }

  setEditing(el: HTMLElement | null) {
    this.editing = el
    this.emit()
  }

  hover(el: HTMLElement | null) {
    if (el === this.hovered) return
    this.hovered = el
    this.emit()
  }

  select(el: HTMLElement | null, additive = false) {
    if (!el) this.selected = []
    else if (!additive) this.selected = [el]
    else if (this.selected.includes(el))
      this.selected = this.selected.filter((s) => s !== el)
    else this.selected = [...this.selected, el]
    this.emit()
  }

  /** Select exactly these (a marquee, Select all, a paste). */
  setSelection(els: HTMLElement[]) {
    if (
      els.length === this.selected.length &&
      els.every((el, i) => el === this.selected[i])
    )
      return
    this.selected = [...els]
    this.emit()
  }

  /** Move the selection to the nearest tagged parent, or first tagged child. */
  selectRelative(direction: "parent" | "child") {
    const el = this.selected[0]
    if (!el) return
    const next =
      direction === "parent"
        ? el.parentElement?.closest<HTMLElement>("[data-src]")
        : el.querySelector<HTMLElement>("[data-src]")
    if (next) this.select(next)
  }

  live() {
    this.selected = this.selected.filter((el) => el.isConnected)
    return this.selected
  }

  private remember(el: HTMLElement, prop: string) {
    let orig = this.originals.get(el)
    if (!orig) {
      this.prune()
      this.originals.set(el, (orig = new Map()))
    }
    if (!orig.has(prop)) orig.set(prop, el.style.getPropertyValue(prop))
  }

  /**
   * Forget elements that left the page (screen-size copies closed, placed
   * elements remounted), so they aren't kept alive. Their edits are records,
   * which stay; only the element's "before" goes.
   */
  private prune() {
    for (const el of this.originals.keys())
      if (!el.isConnected) this.originals.delete(el)
    for (const el of this.textOriginals.keys())
      if (!el.isConnected) this.textOriginals.delete(el)
  }

  private original(el: HTMLElement, prop: string) {
    return this.originals.get(el)?.get(prop) ?? ""
  }

  /** Set CSS properties on the selection, or `targets`, and their peers as one change. */
  apply(
    props: Record<string, string>,
    change: ChangeInput,
    targets: HTMLElement[] = this.live()
  ) {
    const op: Op = { entries: [], texts: [], records: [] }
    const sources = new Map<string, HTMLElement>()
    // A component's look is its props, and its insides are its own.
    for (const el of targets)
      if (styleAllowed(el, change.control) && !sources.has(srcOf(el)))
        sources.set(srcOf(el), el)

    for (const [src, first] of sources) {
      const key = keyOf({ src, control: change.control })
      const before = this.records.get(key)
      op.records.push({
        key,
        before,
        after: {
          src,
          control: change.control,
          label: change.label,
          tag: first.tagName.toLowerCase(),
          ...layerOf(first),
          item:
            first
              .closest("[data-canvas-item]")
              ?.getAttribute("data-canvas-item") ?? "",
          props: { ...before?.props, ...props },
          from: before?.from ?? change.from(first),
          to: change.to,
        },
      })
      bySrc(src).forEach((el, index) => {
        for (const [prop, after] of Object.entries(props)) {
          const now = el.style.getPropertyValue(prop)
          if (now === after) continue
          this.remember(el, prop)
          op.entries.push({ src, index, prop, before: now, after })
        }
      })
    }
    this.commit(op)
  }

  /**
   * Set a prop on the components selected (and every element their lines
   * render), as one change. \`base\` is an element's value in the code; set
   * back to it, the edit goes.
   */
  applyProp(
    prop: { name: string; label: string; value: PropValue },
    base: (el: HTMLElement) => PropValue,
    targets: HTMLElement[] = this.live()
  ) {
    const op: Op = { entries: [], texts: [], records: [] }
    const sources = new Map<string, HTMLElement>()
    for (const el of targets)
      if (isInstance(el) && !sources.has(srcOf(el))) sources.set(srcOf(el), el)
    for (const [src, first] of sources) {
      const control = `prop-${prop.name}`
      const key = keyOf({ src, control })
      const before = this.records.get(key)
      const from = before?.from ?? String(base(first))
      const to = String(prop.value)
      if (!before && from === to) continue
      op.records.push({
        key,
        before,
        after:
          from === to
            ? undefined
            : {
                src,
                control,
                label: prop.label,
                tag: first.tagName.toLowerCase(),
                ...layerOf(first),
                item:
                  first
                    .closest("[data-canvas-item]")
                    ?.getAttribute("data-canvas-item") ?? "",
                props: {},
                prop: { name: prop.name, value: prop.value },
                from,
                to,
              },
      })
    }
    this.commit(op)
  }

  /** Replace one element's own text, as one change. */
  applyText(el: HTMLElement, text: string) {
    const src = srcOf(el)
    const index = bySrc(src).indexOf(el)
    const now = ownText(el)
    if (index < 0 || now === text) return
    if (!this.textOriginals.has(el)) this.textOriginals.set(el, now)
    const record: ChangeRecord = {
      src,
      control: `text-${index}`,
      label: "Text",
      tag: el.tagName.toLowerCase(),
      ...layerOf(el),
      item:
        el.closest("[data-canvas-item]")?.getAttribute("data-canvas-item") ??
        "",
      props: {},
      from: this.textOriginals.get(el) ?? now,
      to: text,
      text,
      index,
    }
    const key = keyOf(record)
    // Typing the original back is no change at all.
    const after = text === record.from ? undefined : record
    this.commit({
      entries: [],
      texts: [{ src, index, before: now, after: text }],
      records: [{ key, before: this.records.get(key), after }],
    })
  }

  /** Undo one change record wherever it renders, as its own undo step. */
  revert(record: ChangeRecord) {
    if (record.text !== undefined) {
      const index = record.index ?? 0
      const el = bySrc(record.src)[index]
      const orig = el && (this.textOriginals.get(el) ?? record.from)
      this.commit({
        entries: [],
        texts: el
          ? [{ src: record.src, index, before: ownText(el), after: orig! }]
          : [],
        records: [{ key: keyOf(record), before: record }],
      })
      return
    }
    const op: Op = {
      entries: [],
      texts: [],
      records: [{ key: keyOf(record), before: record }],
    }
    bySrc(record.src).forEach((el, index) => {
      for (const prop of Object.keys(record.props)) {
        const now = el.style.getPropertyValue(prop)
        const orig = this.original(el, prop)
        if (now !== orig)
          op.entries.push({
            src: record.src,
            index,
            prop,
            before: now,
            after: orig,
          })
      }
    })
    this.commit(op)
  }

  /** Put every edited element back the way it rendered, as one undo step. */
  resetAll() {
    const op: Op = {
      entries: [],
      texts: [],
      records: [...this.records].map(([key, before]) => ({ key, before })),
    }
    const placeOf = (el: HTMLElement) => ({
      src: srcOf(el),
      index: bySrc(srcOf(el)).indexOf(el),
    })
    for (const [el, orig] of this.textOriginals) {
      if (!el.isConnected) continue
      const now = ownText(el)
      if (now !== orig)
        op.texts.push({ ...placeOf(el), before: now, after: orig })
    }
    for (const [el, props] of this.originals) {
      if (!el.isConnected) continue
      for (const [prop, orig] of props) {
        const now = el.style.getPropertyValue(prop)
        if (now !== orig)
          op.entries.push({ ...placeOf(el), prop, before: now, after: orig })
      }
    }
    this.commit(op)
  }

  /** Bring current style edits onto elements that just mounted under `root`. */
  reapply(root: Element) {
    for (const src of this.propSources()) {
      const sel = `[data-src="${CSS.escape(src)}"]`
      if (root.matches(sel) || root.querySelector(sel)) this.showProps(src)
    }
    for (const r of this.records.values()) {
      if (r.prop) continue
      const sel = `[data-src="${CSS.escape(r.src)}"]`
      if (r.text !== undefined) {
        // Retyped words too, on the element the edit was made on.
        const el = bySrc(r.src)[r.index ?? 0]
        if (!el || !(root === el || root.contains(el)) || !ownText(el)) continue
        if (ownText(el) === r.text) continue
        if (!this.textOriginals.has(el)) this.textOriginals.set(el, ownText(el))
        setOwnText(el, r.text)
        continue
      }
      const els = [
        ...(root.matches(sel) ? [root as HTMLElement] : []),
        ...root.querySelectorAll<HTMLElement>(sel),
      ]
      for (const el of els) {
        for (const [prop, value] of Object.entries(r.props)) {
          this.remember(el, prop)
          el.style.setProperty(prop, value)
        }
      }
    }
  }

  /** The style edits on one source line, for copying (clipboard.ts). */
  editsOf(src: string) {
    return [...this.records.values()].filter(
      (r) => r.src === src && r.text === undefined && !r.prop
    )
  }

  /**
   * Give a pasted copy (another source line) the original's style edits,
   * saved; reapply shows them once the copy is on the page.
   */
  adoptEdits(list: ChangeRecord[], to: string) {
    for (const r of list) {
      const copy = { ...r, src: to }
      this.records.set(keyOf(copy), copy)
    }
    if (list.length) this.emit(true)
  }

  /** Drop every edit on a source line that no longer exists (a deleted canvas text). */
  forget(src: string) {
    for (const [key, r] of this.records)
      if (r.src === src) this.records.delete(key)
    this.stale = this.stale.filter((r) => r.src !== src)
    for (const el of [...this.originals.keys()]) {
      if (srcOf(el) === src) this.originals.delete(el)
    }
    for (const el of [...this.textOriginals.keys()]) {
      if (srcOf(el) === src) this.textOriginals.delete(el)
    }
    this.emit(true)
  }

  clearStale() {
    this.stale = []
    this.emit(true)
  }

  /** Collects ops while `batch` runs, so several changes undo as one. */
  private batching: Op | null = null

  /** Run several changes as one undo step. */
  batch(fn: () => void) {
    if (this.batching) return fn()
    const op: Op = { entries: [], texts: [], records: [] }
    this.batching = op
    try {
      fn()
    } finally {
      this.batching = null
      if (
        op.entries.length ||
        op.texts.length ||
        op.records.length ||
        op.step
      ) {
        this.undoStack.push(op)
        this.redoStack = []
        this.emit(true)
      }
    }
  }

  private commit(op: Op) {
    if (!op.entries.length && !op.texts.length && !op.records.length) return
    this.run(op, "after")
    if (this.batching) {
      this.batching.entries.push(...op.entries)
      this.batching.texts.push(...op.texts)
      this.batching.records.push(...op.records)
      return
    }
    this.undoStack.push(op)
    this.redoStack = []
    this.emit(true)
  }

  /** Put a change made outside the editor on the undo stack. */
  pushStep(step: Step) {
    // Inside a batch, the step joins it: one undo for the lot.
    if (this.batching && !this.batching.step) {
      this.batching.step = step
      return
    }
    this.undoStack.push({ entries: [], texts: [], records: [], step })
    this.redoStack = []
    this.emit()
  }

  /** Edits on canvas-made elements, for placed-history.ts to snapshot. */
  placedRecords() {
    return [...this.records.values()].filter((r) => isPlacedSrc(r.src))
  }

  /** Put back the edits on canvas-made elements (undo, redo). */
  setPlacedRecords(list: ChangeRecord[]) {
    for (const [key, r] of this.records)
      if (isPlacedSrc(r.src)) this.records.delete(key)
    for (const r of list) this.records.set(keyOf(r), r)
    this.emit(true)
  }

  private run(op: Op, side: "before" | "after") {
    if (op.step) {
      if (side === "before") op.step.undo()
      else op.step.redo()
    }
    const entries = side === "before" ? [...op.entries].reverse() : op.entries
    for (const entry of entries) {
      const el = elementOfEntry(entry)
      if (!el) continue // not on the page now; its record still changes
      const value = entry[side]
      if (value) el.style.setProperty(entry.prop, value)
      else el.style.removeProperty(entry.prop)
    }
    const texts = side === "before" ? [...op.texts].reverse() : op.texts
    for (const t of texts) {
      const el = elementOfEntry(t)
      if (el) setOwnText(el, t[side])
    }
    // Undo walks back in reverse, so a record changed twice in one op ends up
    // at its first "before".
    const steps = side === "before" ? [...op.records].reverse() : op.records
    const props = new Set<string>()
    for (const step of steps) {
      const r = step[side]
      if (r) this.records.set(step.key, r)
      else this.records.delete(step.key)
      const either = step.before ?? step.after
      if (either?.prop) props.add(either.src)
    }
    for (const src of props) this.showProps(src)
  }

  undo() {
    const op = this.undoStack.pop()
    if (!op) return
    this.run(op, "before")
    this.redoStack.push(op)
    this.emit(true)
  }

  redo() {
    const op = this.redoStack.pop()
    if (!op) return
    this.run(op, "after")
    this.undoStack.push(op)
    this.emit(true)
  }

  get canUndo() {
    return this.undoStack.length > 0
  }
  get canRedo() {
    return this.redoStack.length > 0
  }

  changes() {
    return [...this.records.values()]
  }
}

export const editor = new EditorStore()

// Undo and redo for canvas-made elements: adding, moving, resizing,
// deleting, grouping, pasting, ⌥-copies. Each saved change to the placed
// stores (placed-store.ts onCommit) becomes one step on the editor's undo
// stack, so ⌘Z walks back through style edits and placed changes in the
// order they were made. A step is two snapshots — every placed list, plus
// the edits on placed elements — before and after; the records are
// immutable, so a snapshot is just references.
//
// Changes made in one go (a group, a paste) land as one step: the "before"
// is taken at the first save and the step is closed a task later, or when
// a held operation (holdOpen) finishes.

import { editor, type ChangeRecord } from "./editor-store"
import { components } from "./components-store"
import { images } from "./images-store"
import { imports } from "./imports-store"
import { onCommit, type PlacedStore } from "./placed-store"
import { shapes } from "./shapes-store"
import { texts } from "./texts-store"

const STORES = [
  texts,
  shapes,
  images,
  imports,
  components,
] as unknown as PlacedStore<{
  id: string
}>[]

type Snap = { lists: { id: string }[][]; records: ChangeRecord[] }

const take = (): Snap => ({
  lists: STORES.map((s) => s.list),
  records: editor.placedRecords(),
})

function put(snap: Snap) {
  STORES.forEach((s, i) => s.restoreList(snap.lists[i]!))
  editor.setPlacedRecords(snap.records)
  committed = snap
}

const same = (a: Snap, b: Snap) =>
  a.lists.every((l, i) => l === b.lists[i]) &&
  JSON.stringify(a.records) === JSON.stringify(b.records)

let committed: Snap | null = null
let before: Snap | null = null
let held = 0

function close() {
  if (!before || held) return
  const from = before
  const to = take()
  before = null
  committed = to
  if (same(from, to)) return
  editor.pushStep({ undo: () => put(from), redo: () => put(to) })
}

/**
 * Keep the step open until the returned function is called, which closes
 * it there and then — for a gesture that knows when it's over (a drag, a
 * burst of arrow keys), so an undo straight after finds the step in place.
 */
export function openStep() {
  held++
  if (!before) before = committed ?? take()
  let open = true
  return () => {
    if (!open) return
    open = false
    held--
    close()
  }
}

/** Keep the step open until `work` settles (a paste that awaits images). */
export async function holdOpen<T>(work: () => Promise<T>) {
  held++
  if (!before) before = committed ?? take()
  try {
    return await work()
  } finally {
    held--
    setTimeout(close)
  }
}

if (typeof window !== "undefined") {
  committed = take()
  onCommit(() => {
    if (!before) {
      before = committed ?? take()
      setTimeout(close)
    }
  })
  // Outside a step, follow the editor (restored edits, style changes on
  // placed elements), so the next step starts from what's there. Deferred,
  // so a delete's forget() still counts as part of the delete that follows.
  editor.subscribe(() =>
    queueMicrotask(() => {
      if (!before && committed)
        committed = { lists: committed.lists, records: editor.placedRecords() }
    })
  )
}

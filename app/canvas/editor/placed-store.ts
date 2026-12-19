// The store every kind of canvas-made element shares — texts, shapes,
// images and references each extend PlacedStore with what's their own.
// A store is a list of plain, validated records saved under one
// localStorage key, with a version the layers subscribe to
// (useSyncExternalStore). Adding refuses, with a notice, when the store is
// full, and a save that fails (storage full) says so instead of silently
// losing work.
//
// Also here: trackPointer, the one way every drag and resize follows the
// pointer (and lets go on release, cancel or a lost window). Moving placed
// elements by dragging is move.ts.

import { notify } from "./notice"

/** An id for a new record: 8 lowercase letters and digits. */
export const newId = () => Math.random().toString(36).slice(2, 10)

/** A patch's undefined fields mean "unset" (leaving a frame, losing auto layout). */
export function dropUndefined<T extends object>(o: T): T {
  for (const k of Object.keys(o) as (keyof T)[])
    if (o[k] === undefined) delete o[k]
  return o
}

// Committed changes (a save) are reported here, for undo (placed-history.ts).
// Drags save on release, so a whole drag is one change.
const commitListeners = new Set<() => void>()
let quiet = false

/** Called after every saved change to any placed store. */
export function onCommit(fn: () => void) {
  commitListeners.add(fn)
  return () => commitListeners.delete(fn)
}

/** Run `fn` without reporting its saves (undo putting a state back). */
export function quietly(fn: () => void) {
  quiet = true
  try {
    fn()
  } finally {
    quiet = false
  }
}

export type StoreOptions<T> = {
  /** localStorage key; the document is { v: version, list }. */
  key: string
  version: number
  /** Most records kept; adding past it is refused with a notice. */
  max: number
  /** Checks one stored record; null drops it. Nothing stored is trusted. */
  read: (v: unknown) => T | null
  /** What the records are, for notices: "texts", "shapes"… */
  noun: string
}

/** A record before it has an id (spread over union members, e.g. references). */
export type NewRecord<T> = T extends unknown
  ? Omit<T, "id"> & { id?: string }
  : never

export class PlacedStore<T extends { id: string }> {
  list: T[] = []
  private version = 0
  private listeners = new Set<() => void>()

  constructor(protected readonly opts: StoreOptions<T>) {
    // Loaded at once, so placed elements render before saved edits restore.
    if (typeof window !== "undefined") this.list = this.load()
  }

  /** The stored list, checked record by record. */
  protected load(): T[] {
    try {
      const doc = JSON.parse(
        window.localStorage.getItem(this.opts.key) ?? "null"
      )
      if (doc?.v !== this.opts.version || !Array.isArray(doc.list)) return []
      return doc.list
        .slice(0, this.opts.max)
        .map(this.opts.read)
        .filter(Boolean) as T[]
    } catch {
      return [] // unreadable: start empty
    }
  }

  /** False when the browser wouldn't store it (full or unavailable). */
  protected persist() {
    try {
      window.localStorage.setItem(
        this.opts.key,
        JSON.stringify({ v: this.opts.version, list: this.list })
      )
      return true
    } catch {
      return false
    }
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  getVersion = () => this.version

  /** Tell the layers; `save` also writes the list (drags save on release). */
  protected emit(save: boolean) {
    this.version++
    if (save && !this.persist())
      notify(
        `Couldn't save ${this.opts.noun} — this browser's storage is full. Delete some images or references to make room.`
      )
    this.listeners.forEach((fn) => fn())
    if (save && !quiet) commitListeners.forEach((fn) => fn())
  }

  /** Put a whole list back (undo, redo); saved, not reported as a change. */
  restoreList(list: T[]) {
    quietly(() => {
      this.list = list
      this.emit(true)
    })
  }

  get(id: string) {
    return this.list.find((r) => r.id === id)
  }

  /** Room for `n` more, or a notice saying the canvas is full of these. */
  hasRoom(n = 1) {
    if (this.list.length + n <= this.opts.max) return true
    notify(
      `The canvas holds up to ${this.opts.max} ${this.opts.noun}. Delete some to add more.`
    )
    return false
  }

  /** Adds a record and returns its id, or null when the store is full. */
  add(record: NewRecord<T>): string | null {
    if (!this.hasRoom()) return null
    const id = record.id ?? newId()
    this.list = [...this.list, { ...record, id } as unknown as T]
    this.emit(true)
    return id
  }

  update(id: string, patch: Partial<T>, save = false) {
    this.list = this.list.map((r) =>
      r.id === id ? dropUndefined({ ...r, ...patch }) : r
    )
    this.emit(save)
  }

  /** Where it sits; drags update without saving and save on release. */
  move(id: string, x: number, y: number, save = false) {
    this.update(id, { x, y } as unknown as Partial<T>, save)
  }

  remove(id: string) {
    this.list = this.list.filter((r) => r.id !== id)
    this.emit(true)
  }
}

/**
 * Follow the pointer until it's released — or the gesture is cancelled or
 * the window loses it, which a plain pointerup listener would miss and
 * leave the drag stuck to the pointer. `end` runs once either way.
 */
export function trackPointer(
  onMove: (e: PointerEvent) => void,
  onEnd: (e: PointerEvent | null) => void
): () => void {
  const move = (e: PointerEvent) => onMove(e)
  const up = (e: PointerEvent) => finish(e)
  const lost = () => finish(null)
  function finish(e: PointerEvent | null) {
    window.removeEventListener("pointermove", move)
    window.removeEventListener("pointerup", up)
    window.removeEventListener("pointercancel", lost)
    window.removeEventListener("blur", lost)
    onEnd(e)
  }
  window.addEventListener("pointermove", move)
  window.addEventListener("pointerup", up)
  window.addEventListener("pointercancel", lost)
  window.addEventListener("blur", lost)
  // Stop following without ending: for a gesture that hands over to another.
  return () => {
    window.removeEventListener("pointermove", move)
    window.removeEventListener("pointerup", up)
    window.removeEventListener("pointercancel", lost)
    window.removeEventListener("blur", lost)
  }
}

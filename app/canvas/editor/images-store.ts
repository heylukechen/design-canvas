// Images added to the canvas — new design content, like text elements. The
// files live in this browser's IndexedDB (too big for localStorage); a small
// list in localStorage says where each sits. Its look — size, fit, radius,
// opacity, border, shadow — is CSS on its element, set through the editor as
// ordinary change records, so it undoes, saves and exports like any edit.

import { isId, isNum, type Nest, readItem, readNest } from "./nest"
import { dropUndefined, newId, PlacedStore } from "./placed-store"
import { CANVAS_KEYS, IMAGE_DB } from "../storage-keys"
import { imageIdsOf } from "../pages-store"

export type CanvasImage = Nest & {
  id: string
  /** Card it sits on (moves with it), or null for the canvas. */
  item: string | null
  x: number
  y: number
  /** Size it was placed at, in canvas px; later sizes are edits. */
  w: number
  h: number
  /** The file's own pixels, name and stored bytes. */
  natW: number
  natH: number
  name: string
  bytes: number
  type: string
}

const KEY = CANVAS_KEYS.images
const VERSION = 1
const MAX = 100
const DB = IMAGE_DB.name
const STORE = IMAGE_DB.store

/** Longest side kept on upload, so a phone photo doesn't slow the canvas. */
export const MAX_SIDE = 2000
/** Largest size an image is placed at on the canvas, in canvas px. */
export const PLACE_WIDTH = 360

/** Shadow presets for images (Tailwind's sm / md / lg), the only ones allowed. */
// Tailwind's own shadow-sm / md / lg: tokens.json has no shadow scale, and
// shadows are black at low alpha in both themes, as Tailwind's are.
export const IMAGE_SHADOWS = {
  none: "none",
  sm: "0 1px 2px 0 rgb(0 0 0 / 0.05)",
  md: "0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)",
  lg: "0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)",
} as const

export const imageSrc = (id: string) => `canvas-image/${id}.tsx:1:1`
export const isImageSrc = (src: string) => src.startsWith("canvas-image/")

function read(v: unknown): CanvasImage | null {
  const t = v as Record<string, unknown> | null
  if (!t || !isId(t.id) || readItem(t.item) === undefined) return null
  if (
    ![t.x, t.y].every((n) => isNum(n)) ||
    ![t.w, t.h, t.natW, t.natH, t.bytes].every((n) => isNum(n) && n >= 0)
  ) {
    return null
  }
  if (typeof t.name !== "string" || t.name.length > 200) return null
  if (typeof t.type !== "string" || !/^image\/[\w.+-]+$/.test(t.type))
    return null
  if (!readNest(t)) return null
  return t as unknown as CanvasImage
}

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function idb<T>(
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>
) {
  const d = await db()
  return new Promise<T>((resolve, reject) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE))
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

/** Decode, shrink to MAX_SIDE if needed, and re-encode in a web format. */
export async function prepareImage(file: Blob, name: string) {
  // SVG stays vector: keep the file, read its size from an <img>.
  if (file.type === "image/svg+xml") {
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      return {
        blob: file,
        natW: img.naturalWidth || 300,
        natH: img.naturalHeight || 150,
        name: name.slice(0, 200) || "image",
      }
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const natW = Math.round(bitmap.width * scale)
  const natH = Math.round(bitmap.height * scale)
  let blob = file
  const webType = /^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(file.type)
  if (scale < 1 || !webType) {
    const canvas = document.createElement("canvas")
    canvas.width = natW
    canvas.height = natH
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, natW, natH)
    const type = file.type === "image/png" ? "image/png" : "image/webp"
    blob = await new Promise<Blob>((res, rej) =>
      canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, 0.9)
    )
  }
  bitmap.close()
  return { blob, natW, natH, name: name.slice(0, 200) || "image" }
}

class ImagesStore extends PlacedStore<CanvasImage> {
  /** Object URLs for the stored files, once read. */
  urls = new Map<string, string>()

  constructor() {
    // Placement loads at once (PlacedStore) so images render before saved
    // edits restore; the files follow from IndexedDB.
    super({ key: KEY, version: VERSION, max: MAX, read, noun: "images" })
    if (typeof window === "undefined") return
    for (const img of this.list) void this.loadFile(img.id)
    void this.sweep()
  }

  /**
   * Deleting keeps the file, so undo can bring the image back; files no
   * image points at any more are cleared here, on the next visit.
   */
  private async sweep() {
    try {
      const keys = await idb<IDBValidKey[]>("readonly", (s) => s.getAllKeys())
      // Files are shared across pages: keep what any page points at.
      const kept = imageIdsOf(window.localStorage)
      for (const i of this.list) kept.add(i.id)
      for (const k of keys)
        if (typeof k === "string" && !kept.has(k))
          await idb("readwrite", (s) => s.delete(k))
    } catch {
      // IndexedDB unavailable: nothing to clear.
    }
  }

  private async loadFile(id: string) {
    try {
      const blob = await idb<Blob | undefined>("readonly", (s) => s.get(id))
      if (blob) {
        this.urls.set(id, URL.createObjectURL(blob))
        this.emit(false)
      }
    } catch {
      // IndexedDB unavailable — the image shows as an empty frame.
    }
  }

  private loading = new Set<string>()

  /** Make sure a file's object URL is loaded (a shape's fill image uses one). */
  ensureUrl(id: string) {
    if (this.urls.has(id) || this.loading.has(id)) return
    this.loading.add(id)
    void this.loadFile(id).finally(() => this.loading.delete(id))
  }

  /** Store a picture without placing it: a shape's fill. Resolves with its file id. */
  async storeFile(file: Blob, name: string) {
    const prepared = await prepareImage(file, name)
    const id = newId()
    await idb("readwrite", (s) => s.put(prepared.blob, id))
    this.urls.set(id, URL.createObjectURL(prepared.blob))
    this.emit(false)
    return { id, name: prepared.name }
  }

  /** Store a file under an id as it is (opening a canvas file). */
  async putFile(id: string, blob: Blob) {
    await idb("readwrite", (s) => s.put(blob, id))
  }

  async blobOf(id: string) {
    return idb<Blob | undefined>("readonly", (s) => s.get(id)).catch(
      () => undefined
    )
  }

  /** Store a file and place it; returns the new image's id, or null when full. */
  async addFile(
    file: Blob,
    name: string,
    at: { item: string | null; x: number; y: number } & Nest
  ) {
    if (!this.hasRoom()) return null
    const prepared = await prepareImage(file, name)
    const id = newId()
    await idb("readwrite", (s) => s.put(prepared.blob, id))
    const w = Math.min(PLACE_WIDTH, prepared.natW)
    const h = Math.round((w / prepared.natW) * prepared.natH)
    this.urls.set(id, URL.createObjectURL(prepared.blob))
    return this.add({
      id,
      item: at.item,
      ...(at.parent ? { parent: at.parent } : {}),
      ...(at.order !== undefined ? { order: at.order } : {}),
      x: at.x - w / 2,
      y: at.y - h / 2,
      w,
      h,
      natW: prepared.natW,
      natH: prepared.natH,
      name: prepared.name,
      bytes: prepared.blob.size,
      type: prepared.blob.type,
    })
  }

  /** Swap an image's file, keeping where it sits and how it's styled. */
  async replace(id: string, file: Blob, name: string) {
    const prepared = await prepareImage(file, name)
    await idb("readwrite", (s) => s.put(prepared.blob, id))
    const old = this.urls.get(id)
    if (old) URL.revokeObjectURL(old)
    this.urls.set(id, URL.createObjectURL(prepared.blob))
    this.update(
      id,
      {
        natW: prepared.natW,
        natH: prepared.natH,
        name: prepared.name,
        bytes: prepared.blob.size,
        type: prepared.blob.type,
      },
      true
    )
  }

  /** A copy with its own file (⌘C / ⌘V, ⌥-drag), placed as `place` says. */
  async copy(id: string, place: Partial<CanvasImage>) {
    const from = this.get(id)
    if (!from || !this.hasRoom()) return null
    const blob = await this.blobOf(id)
    if (!blob) return null
    const copy = newId()
    await idb("readwrite", (s) => s.put(blob, copy))
    this.urls.set(copy, URL.createObjectURL(blob))
    return this.add(dropUndefined({ ...from, ...place, id: copy }))
  }
}

export const images = new ImagesStore()

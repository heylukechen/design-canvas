// Saved layout: camera + positions keyed by registry ID. Never membership,
// names, dimensions or preview content — those live in the registry.

import { CANVAS_KEYS } from "./storage-keys"

export type Camera = { x: number; y: number; z: number }
export type Point = { x: number; y: number }
export type SavedLayout = {
  camera: Camera | null
  positions: Record<string, Point>
}

const KEY = CANVAS_KEYS.layout
const VERSION = 1
const MAX_BYTES = 64_000
const MAX_POSITIONS = 500

export const MIN_ZOOM = 0.1
export const MAX_ZOOM = 4
export const MAX_COORD = 1_000_000

const isNum = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n)
const inRange = (n: number) => Math.abs(n) <= MAX_COORD

export const clampZoom = (z: number) =>
  Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))
export const clampCoord = (n: number) =>
  Math.min(MAX_COORD, Math.max(-MAX_COORD, n))

function readCamera(v: unknown): Camera | null {
  if (!v || typeof v !== "object") return null
  const { x, y, z } = v as Record<string, unknown>
  if (!isNum(x) || !isNum(y) || !isNum(z) || !inRange(x) || !inRange(y))
    return null
  if (z < MIN_ZOOM || z > MAX_ZOOM) return null
  return { x, y, z }
}

export function loadLayout(ids: Set<string>): SavedLayout {
  const empty: SavedLayout = { camera: null, positions: {} }
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw || raw.length > MAX_BYTES) return empty
    const doc = JSON.parse(raw) as Record<string, unknown>
    if (!doc || doc.v !== VERSION) return empty
    const positions: Record<string, Point> = {}
    const src = doc.positions
    if (src && typeof src === "object") {
      for (const [id, p] of Object.entries(src).slice(0, MAX_POSITIONS)) {
        if (!ids.has(id) || !p || typeof p !== "object") continue
        const { x, y } = p as Record<string, unknown>
        if (isNum(x) && isNum(y) && inRange(x) && inRange(y))
          positions[id] = { x, y }
      }
    }
    return { camera: readCamera(doc.camera), positions }
  } catch {
    return empty
  }
}

export function saveLayout(layout: {
  camera: Camera
  positions: Record<string, Point>
}) {
  try {
    const doc = JSON.stringify({ v: VERSION, ...layout })
    if (doc.length <= MAX_BYTES) window.localStorage.setItem(KEY, doc)
  } catch {
    // Storage unavailable or full — the canvas keeps working unsaved.
  }
}

// The canvas camera as last applied — pan offset in screen px and zoom —
// published by canvas-host.tsx whenever it writes the world's transform, so
// the editor converts between screen and canvas units without reading CSS.

export type CameraState = { x: number; y: number; z: number }

let current: CameraState = { x: 0, y: 0, z: 1 }

export const currentCamera = () => current
export const publishCamera = (c: CameraState) => {
  current = c
}

/**
 * Screen space the editor's panels and bars cover, so Fit all centres the
 * cards in what's left. Zero without the editor.
 */
export type ViewInsets = {
  left: number
  right: number
  top: number
  bottom: number
}
let insets: ViewInsets = { left: 0, right: 0, top: 0, bottom: 0 }
export const viewInsets = () => insets
export const publishViewInsets = (next: ViewInsets) => {
  insets = next
}

/**
 * What the editor wants from a plain left-drag: a selection box on the
 * empty canvas (its Move tool) instead of a pan, or a pan from anywhere
 * (its Hand tool). Both off without the editor, where a drag pans.
 */
export const canvasGestures = { marquee: false, hand: false }

/** A box in canvas units. */
export type WorldRect = { x: number; y: number; w: number; h: number }

/** The camera moves the editor asks for; the canvas host carries them out. */
export type CanvasView = {
  fitAll: () => void
  /** Bring a box into view, zoomed in as far as fits (up to 200%). */
  fitRect: (r: WorldRect) => void
  zoomBy: (factor: number) => void
  /** An exact zoom level, about the middle of the view. */
  zoomTo: (z: number) => void
}
let view: CanvasView | null = null
export const canvasView = () => view
export const publishCanvasView = (v: CanvasView | null) => {
  view = v
}

// The selection's box, for Zoom to selection in the camera bar's menu
// (the bar belongs to the host, the selection to the editor).
let selection: () => WorldRect | null = () => null
export const selectionRect = () => selection()
export const publishSelectionRect = (read: () => WorldRect | null) => {
  selection = read
}

// Undo for what the host moves (cards): the host records a step, the editor
// puts it on its undo stack. Nothing records without the editor.
export type HistoryStep = { undo: () => void; redo: () => void }
let history: ((step: HistoryStep) => void) | null = null
export const publishHistory = (fn: ((step: HistoryStep) => void) | null) => {
  history = fn
}
export const recordStep = (step: HistoryStep) => history?.(step)

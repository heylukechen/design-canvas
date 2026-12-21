// View tools for the canvas: rulers with layout guides, X-ray outlines, the
// screen-sizes view, and whether ⌥ is held for measuring. Toggles and guides
// are a per-viewer convenience saved in this browser; nothing here is design
// content.

import type { AnnotateTool } from "./annotations-store"
import { currentCamera } from "../camera"
import { CANVAS_KEYS } from "../storage-keys"

export type Guides = { h: number[]; v: number[] }

const KEY = CANVAS_KEYS.tools
const VERSION = 1
const MAX_GUIDES = 100
const LIMIT = 1_000_000

const finite = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= LIMIT

function readGuides(v: unknown): number[] {
  return Array.isArray(v) ? v.filter(finite).slice(0, MAX_GUIDES) : []
}

/** Design mode's tools: select, hand (pan), text, or a shape to draw (canvas-shapes). */
export type DesignTool =
  | "select"
  | "hand"
  | "text"
  | "rect"
  | "ellipse"
  | "line"
  | "frame"
  | "section"
  | "scale"

/**
 * What a drag on a card's own element does (they can't move; see
 * card-drag.tsx): say why in a notice, lift a copy out to carry, or point at
 * the card's move handle while the pointer is down.
 */
export const CARD_DRAGS = ["notice", "lift", "hint"] as const
export type CardDrag = (typeof CARD_DRAGS)[number]

class ToolsStore {
  /** How a drag on a card's own element responds. */
  cardDrag: CardDrag = "lift"
  rulers = false
  xray = false
  /** Frames' layout grids shown (they're a drawing aid, so this hides them all). */
  grids = true
  /** Canvas item shown at several widths, or null. */
  sizesItem: string | null = null
  /** Design (edit the cards) or Annotate (comment on them), as in Figma. */
  mode: "design" | "annotate" = "design"
  /** Design mode's tool: select, or Text to place a new text element. */
  designTool: DesignTool = "select"
  /** The annotation tool in hand; it takes the pointer over the canvas. */
  annotate: AnnotateTool | null = null
  /** The left panel: Layers or Assets, or closed. */
  leftPanel: "layers" | "assets" | null = "layers"
  measuring = false
  guides: Guides = { h: [], v: [] }
  /** The toolbar's width, measured, to tell when it fits between the panels. */
  toolbarWidth = 0
  /** The left panel a narrow window closed, to open again when it widens. */
  private closedForRoom: "layers" | "assets" | null = null
  private loaded = false
  private version = 0
  private listeners = new Set<() => void>()

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  getVersion = () => this.version
  setToolbarWidth(w: number) {
    if (Math.abs(w - this.toolbarWidth) < 1) return
    this.toolbarWidth = w
    this.emit()
  }
  /**
   * Re-lay the panels when the window resizes past where the toolbar fits,
   * or past where both side panels fit. Narrower than that they take turns,
   * so the left panel closes and Properties shows; it opens again when the
   * window has room, unless a panel was opened or closed in between.
   */
  watchWindow() {
    let was = ""
    let roomy = true
    const check = () => {
      const both = roomForBoth()
      if (roomy && !both && this.leftPanel) {
        this.closedForRoom = this.leftPanel
        this.leftPanel = null
      } else if (!roomy && both && this.closedForRoom) {
        this.leftPanel = this.closedForRoom
        this.closedForRoom = null
      }
      roomy = both
      const now = `${crowded(false)}|${crowded(true)}|${both}`
      if (now !== was) {
        was = now
        this.emit()
      }
    }
    check()
    window.addEventListener("resize", check)
    return () => window.removeEventListener("resize", check)
  }
  private emit(save = false) {
    this.version++
    if (save) this.save()
    this.listeners.forEach((fn) => fn())
  }

  load() {
    if (this.loaded) return
    this.loaded = true
    try {
      const doc = JSON.parse(window.localStorage.getItem(KEY) ?? "null")
      if (doc?.v === VERSION) {
        this.rulers = doc.rulers === true
        this.xray = doc.xray === true
        this.grids = doc.grids !== false
        if (CARD_DRAGS.includes(doc.cardDrag)) this.cardDrag = doc.cardDrag
        this.guides = {
          h: readGuides(doc.guides?.h),
          v: readGuides(doc.guides?.v),
        }
      }
    } catch {
      // Unreadable — start with everything off.
    }
    this.emit()
  }

  private save() {
    try {
      window.localStorage.setItem(
        KEY,
        JSON.stringify({
          v: VERSION,
          rulers: this.rulers,
          xray: this.xray,
          grids: this.grids,
          cardDrag: this.cardDrag,
          guides: this.guides,
        })
      )
    } catch {
      // Storage unavailable — tools still work for this visit.
    }
  }

  toggleRulers = () => {
    this.rulers = !this.rulers
    this.emit(true)
  }
  setMode = (mode: "design" | "annotate") => {
    this.mode = mode
    this.annotate = mode === "annotate" ? (this.annotate ?? "select") : null
    this.designTool = "select"
    this.emit()
  }
  setDesignTool = (tool: DesignTool) => {
    if (this.mode !== "design") this.setMode("design")
    this.designTool = tool
    this.emit()
  }
  /** Picking an annotation tool switches to Annotate mode. */
  setAnnotate = (tool: AnnotateTool | null) => {
    if (tool && this.mode !== "annotate") this.mode = "annotate"
    this.annotate = tool
    this.emit()
  }
  setLeftPanel = (panel: "layers" | "assets" | null) => {
    this.leftPanel = panel
    this.closedForRoom = null
    this.emit()
  }
  toggleGrids = () => {
    this.grids = !this.grids
    this.emit(true)
  }
  setCardDrag = (v: CardDrag) => {
    this.cardDrag = v
    this.emit(true)
  }
  toggleXray = () => {
    this.xray = !this.xray
    this.emit(true)
  }
  showSizes = (item: string | null) => {
    this.sizesItem = item
    this.emit()
  }
  setMeasuring(on: boolean) {
    if (on === this.measuring) return
    this.measuring = on
    this.emit()
  }

  addGuide(axis: keyof Guides, at: number) {
    if (this.guides[axis].length >= MAX_GUIDES || !finite(at)) return -1
    this.guides = { ...this.guides, [axis]: [...this.guides[axis], at] }
    this.emit(true)
    return this.guides[axis].length - 1
  }
  moveGuide(axis: keyof Guides, index: number, at: number, save = false) {
    if (!finite(at)) return
    const list = [...this.guides[axis]]
    list[index] = at
    this.guides = { ...this.guides, [axis]: list }
    this.emit(save)
  }
  removeGuide(axis: keyof Guides, index: number) {
    this.guides = {
      ...this.guides,
      [axis]: this.guides[axis].filter((_, i) => i !== index),
    }
    this.emit(true)
  }
  clearGuides = () => {
    this.guides = { h: [], v: [] }
    this.emit(true)
  }
}

export const tools = new ToolsStore()

export type Camera = { x: number; y: number; z: number }

/**
 * The canvas camera, read from the world layer's transform (the canvas host
 * owns the camera; the tools only follow it). Screen = camera + canvas × z.
 */
export function readCamera(): Camera {
  // Published by the canvas host as it moves the world (../camera.ts).
  return currentCamera()
}

/** Ruler and guide band thickness, in screen px. */
export const RULER = 20

/** Width of the Properties panel on the right. */
export const PANEL = 320
/** Width of the Layers / Assets panel on the left. */
export const LEFT_PANEL = 280

/** Top and side inset for panels: past the rulers when they're on. */
export const inset = () => (tools.rulers ? RULER + 8 : 12)

/** Least canvas kept between the side panels; narrower, they take turns. */
const MIN_CANVAS = 240

/** Whether the window has room for both side panels with canvas between. */
export const roomForBoth = () =>
  typeof window === "undefined" ||
  window.innerWidth - 2 * inset() - LEFT_PANEL - PANEL >= MIN_CANVAS

/**
 * Whether the Properties panel shows: in edit mode, unless the Layers panel
 * is open in a window too narrow for both.
 */
export const rightPanelShown = (enabled: boolean) =>
  enabled && (!tools.leftPanel || roomForBoth())

/** Space the side panels take from the window's edges. */
export const sides = (rightOpen: boolean) => ({
  left: tools.leftPanel ? inset() + LEFT_PANEL : 0,
  right: rightOpen ? inset() + PANEL : 0,
})

/** True when the toolbar doesn't fit between the side panels. */
export function crowded(rightOpen: boolean) {
  if (typeof window === "undefined" || !tools.toolbarWidth) return false
  const { left, right } = sides(rightOpen)
  return window.innerWidth - left - right < tools.toolbarWidth + 24
}

/** Top of the side panels: below the toolbar when it doesn't fit between them. */
export const panelTop = (rightOpen: boolean) =>
  inset() + (crowded(rightOpen) ? 52 : 0)

/** Left edge for sheets: past the vertical ruler and the left panel when open. */
export const leftEdge = () => inset() + (tools.leftPanel ? LEFT_PANEL + 12 : 0)

/**
 * Whether an element is on screen for overlays: with the screen-sizes view
 * open, only its copies are — the canvas behind is covered.
 */
export const inView = (el: Element) =>
  !tools.sizesItem || !!el.closest("[data-canvas-copy]")

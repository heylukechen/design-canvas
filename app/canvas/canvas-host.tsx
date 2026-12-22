"use client"

import * as React from "react"

import {
  canvasGestures,
  publishCamera,
  publishCanvasView,
  recordStep,
  selectionRect,
  viewInsets,
  type WorldRect,
} from "./camera"
import { CanvasControls } from "./canvas-controls"
import { CanvasItemView, MOVE_HINT_ID, type Controller } from "./canvas-item"
import { canScroll, isInteractive } from "./gestures"
import { CARDS } from "./cards"
import { placeCards, type Placed, type Unplaced } from "./place-cards"
import { useCanvasItems } from "./use-canvas-items"
import {
  clampCoord,
  clampZoom,
  loadLayout,
  saveLayout,
  type Camera,
  type Point,
} from "./layout-store"

// Camera, gestures and placement. Content lives in ./cards.tsx; this file
// should not need to change to add or remove a preview.

const DEFAULT_CAMERA: Camera = { x: 80, y: 96, z: 1 }
const FIT_PADDING = 64
const ZOOM_STEP = 1.2
const PAN_STEP = 60
const DRAG_THRESHOLD = 3
/** How long new cards' sizes must hold still before their places are kept. */
const SETTLE = 600

type Gesture =
  | { kind: "none" }
  | {
      kind: "pan"
      pointerId: number
      sx: number
      sy: number
      origin: Camera
      moved: boolean
    }
  | {
      kind: "item"
      pointerId: number
      id: string
      sx: number
      sy: number
      origin: Point
      /** Past the drag threshold: a press on the card's name that hasn't
          moved is a click, which copies the name. */
      moved: boolean
    }
  | { kind: "touch"; startMid: Point; startDist: number; origin: Camera }

export function CanvasHost() {
  const items = useCanvasItems()
  const viewportRef = React.useRef<HTMLDivElement>(null)
  const worldRef = React.useRef<HTMLDivElement>(null)
  const zoomLabelRef = React.useRef<HTMLSpanElement>(null)

  const camera = React.useRef<Camera>(DEFAULT_CAMERA)
  const positions = React.useRef<Record<string, Point>>({})
  const elements = React.useRef(new Map<string, HTMLElement>())
  const sizes = React.useRef(new Map<string, { w: number; h: number }>())
  const gesture = React.useRef<Gesture>({ kind: "none" })
  const touches = React.useRef(new Map<number, Point>())
  const spaceHeld = React.useRef(false)
  const frame = React.useRef(0)
  const saveTimer = React.useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  )
  const keyMove = React.useRef<{ id: string; from: Point } | null>(null)
  const keyTimer = React.useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  )
  const resizeObserver = React.useRef<ResizeObserver | null>(null)
  const hadSavedCamera = React.useRef(false)
  const unsettled = React.useRef(new Set<string>())
  const settleTimer = React.useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  )
  const firstFit = React.useRef<Camera | null>(null)

  // Everything below reads refs only, so one instance lives for the page.
  const api = React.useMemo(() => {
    const apply = () => {
      frame.current = 0
      const { x, y, z } = camera.current
      if (worldRef.current)
        worldRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${z})`
      publishCamera({ x, y, z })
      if (zoomLabelRef.current)
        zoomLabelRef.current.textContent = `${Math.round(z * 100)}%`
    }
    const schedule = () => {
      if (!frame.current) frame.current = requestAnimationFrame(apply)
    }
    const save = () => {
      clearTimeout(saveTimer.current)
      saveTimer.current = undefined
      saveLayout({
        camera: camera.current,
        positions: Object.fromEntries(
          Object.entries(positions.current).filter(
            ([id]) => !unsettled.current.has(id)
          )
        ),
      })
    }
    const queueSave = () => {
      clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(save, 400)
    }
    const setCamera = (c: Camera) => {
      const z = clampZoom(c.z)
      if (![c.x, c.y, z].every(Number.isFinite)) return
      camera.current = { x: clampCoord(c.x), y: clampCoord(c.y), z }
      schedule()
      queueSave()
    }
    const viewportPoint = (clientX: number, clientY: number): Point => {
      const r = viewportRef.current!.getBoundingClientRect()
      return { x: clientX - r.left, y: clientY - r.top }
    }
    const zoomAt = (p: Point, factor: number) => {
      const { x, y, z } = camera.current
      const nz = clampZoom(z * factor)
      const wx = (p.x - x) / z
      const wy = (p.y - y) / z
      setCamera({ x: p.x - wx * nz, y: p.y - wy * nz, z: nz })
    }
    const zoomCentre = (factor: number) => {
      const el = viewportRef.current
      if (el) zoomAt({ x: el.clientWidth / 2, y: el.clientHeight / 2 }, factor)
    }
    const panBy = (dx: number, dy: number) => {
      const c = camera.current
      setCamera({ ...c, x: c.x + dx, y: c.y + dy })
    }
    const placeItem = (id: string) => {
      const el = elements.current.get(id)
      const p = positions.current[id]
      if (el && p) el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`
    }
    // Cards that have never had a position. A card's content can arrive after
    // its frame, so they're laid out again as they grow, and keep their
    // places once they've stopped (or as soon as one is moved).
    const placeNew = () => {
      const placed: Placed[] = []
      const fresh: Unplaced[] = []
      for (const { id, group, width } of CARDS) {
        const el = elements.current.get(id)
        if (!el) continue
        // The card's own width: its name's row can be wider.
        const size = { w: width, h: el.offsetHeight }
        const p = positions.current[id]
        if (p && !unsettled.current.has(id))
          placed.push({ ...p, ...size, group })
        else fresh.push({ id, group, ...size })
      }
      if (!fresh.length) return
      Object.assign(positions.current, placeCards(placed, fresh))
      for (const { id } of fresh) {
        unsettled.current.add(id)
        placeItem(id)
      }
      clearTimeout(settleTimer.current)
      settleTimer.current = setTimeout(settle, SETTLE)
    }
    const settle = () => {
      clearTimeout(settleTimer.current)
      if (!unsettled.current.size) return
      unsettled.current.clear()
      // The first view was fitted before they were in place.
      if (camera.current === firstFit.current) fitAll()
      queueSave()
    }
    const setItemPosition = (id: string, p: Point) => {
      positions.current[id] = { x: clampCoord(p.x), y: clampCoord(p.y) }
      placeItem(id)
      queueSave()
    }
    // A card moved by the arrow keys: a burst is one undo step, recorded
    // a moment after the last press.
    const endKeyMove = () => {
      clearTimeout(keyTimer.current)
      const m = keyMove.current
      keyMove.current = null
      const to = m && positions.current[m.id]
      if (!m || !to) return
      const [from, now, id] = [m.from, { ...to }, m.id]
      if (from.x === now.x && from.y === now.y) return
      recordStep({
        undo: () => setItemPosition(id, from),
        redo: () => setItemPosition(id, now),
      })
    }
    const fitAll = () => {
      const el = viewportRef.current
      if (!el) return
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity
      for (const [id, p] of Object.entries(positions.current)) {
        const s = sizes.current.get(id)
        if (!s || (s.w === 0 && s.h === 0)) continue
        minX = Math.min(minX, p.x)
        minY = Math.min(minY, p.y)
        maxX = Math.max(maxX, p.x + s.w)
        maxY = Math.max(maxY, p.y + s.h)
      }
      // Things placed on the canvas itself (shapes, texts, references)
      // count too, measured where they are now.
      const cam = camera.current
      const vr = el.getBoundingClientRect()
      for (const free of worldRef.current?.querySelectorAll(
        "[data-canvas-free] > *"
      ) ?? []) {
        const r = free.getBoundingClientRect()
        if (!r.width && !r.height) continue
        const x = (r.left - vr.left - cam.x) / cam.z
        const y = (r.top - vr.top - cam.y) / cam.z
        minX = Math.min(minX, x)
        minY = Math.min(minY, y)
        maxX = Math.max(maxX, x + r.width / cam.z)
        maxY = Math.max(maxY, y + r.height / cam.z)
      }
      if (!Number.isFinite(minX)) return
      fitRect({ x: minX, y: minY, w: maxX - minX, h: maxY - minY }, 1)
    }
    // A box of the canvas, centred in the space the editor's panels and
    // bars leave, zoomed in no further than `maxZoom`.
    const fitRect = (r: WorldRect, maxZoom = 2) => {
      const el = viewportRef.current
      if (!el) return
      const w = Math.max(1, r.w)
      const h = Math.max(1, r.h)
      const inset = viewInsets()
      const room = {
        w: el.clientWidth - inset.left - inset.right - FIT_PADDING * 2,
        h: el.clientHeight - inset.top - inset.bottom - FIT_PADDING * 2,
      }
      const z = clampZoom(Math.min(room.w / w, room.h / h, maxZoom))
      setCamera({
        x: inset.left + FIT_PADDING + (room.w - w * z) / 2 - r.x * z,
        y: inset.top + FIT_PADDING + (room.h - h * z) / 2 - r.y * z,
        z,
      })
    }
    const zoomTo = (z: number) => zoomCentre(z / camera.current.z)
    const resetCamera = () => setCamera(DEFAULT_CAMERA)
    const endGesture = () => {
      const g = gesture.current
      gesture.current = { kind: "none" }
      if (g.kind === "item") {
        queueSave()
        const to = positions.current[g.id]
        if (g.moved && to) {
          const [from, now, id] = [g.origin, { ...to }, g.id]
          recordStep({
            undo: () => setItemPosition(id, from),
            redo: () => setItemPosition(id, now),
          })
        }
      }
      return g
    }

    const controller: Controller = {
      register(id, el) {
        const ro = resizeObserver.current
        const prev = elements.current.get(id)
        if (prev && ro) ro.unobserve(prev)
        if (!el) {
          elements.current.delete(id)
          return
        }
        elements.current.set(id, el)
        sizes.current.set(id, { w: el.offsetWidth, h: el.offsetHeight })
        ro?.observe(el)
        placeItem(id)
      },
      startItemDrag(id, e) {
        if (
          e.button !== 0 ||
          spaceHeld.current ||
          gesture.current.kind !== "none"
        )
          return
        if (touches.current.size > 1) return
        settle()
        const p = positions.current[id]
        if (!p) return
        e.preventDefault()
        e.stopPropagation()
        e.currentTarget.setPointerCapture(e.pointerId)
        gesture.current = {
          kind: "item",
          pointerId: e.pointerId,
          id,
          sx: e.clientX,
          sy: e.clientY,
          origin: p,
          moved: false,
        }
      },
      moveItemBy(id, dx, dy) {
        settle()
        const p = positions.current[id]
        if (!p) return
        if (keyMove.current && keyMove.current.id !== id) endKeyMove()
        keyMove.current ??= { id, from: { ...p } }
        clearTimeout(keyTimer.current)
        keyTimer.current = setTimeout(endKeyMove, 600)
        positions.current[id] = {
          x: clampCoord(p.x + dx),
          y: clampCoord(p.y + dy),
        }
        placeItem(id)
        queueSave()
      },
    }

    return {
      apply,
      schedule,
      save,
      setCamera,
      viewportPoint,
      zoomAt,
      zoomCentre,
      panBy,
      placeItem,
      placeNew,
      fitAll,
      fitRect,
      zoomTo,
      resetCamera,
      endGesture,
      controller,
    }
  }, [])

  // The editor's zoom keys and menus go through this.
  React.useEffect(() => {
    publishCanvasView({
      fitAll: api.fitAll,
      fitRect: api.fitRect,
      zoomBy: api.zoomCentre,
      zoomTo: api.zoomTo,
    })
    return () => publishCanvasView(null)
  }, [api])

  // Measure items: cached, refreshed only when an item's box changes.
  React.useEffect(() => {
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const el = entry.target as HTMLElement
        const id = el.dataset.canvasItem
        if (id) sizes.current.set(id, { w: el.offsetWidth, h: el.offsetHeight })
      }
      if (unsettled.current.size) api.placeNew()
    })
    resizeObserver.current = ro
    for (const el of elements.current.values()) ro.observe(el)
    return () => {
      ro.disconnect()
      resizeObserver.current = null
    }
  }, [api])

  // Saved layout, then gestures, keyboard and document styles.
  React.useEffect(() => {
    const viewport = viewportRef.current
    const world = worldRef.current
    if (!viewport || !world) return

    const saved = loadLayout(new Set(CARDS.map((i) => i.id)))
    for (const { id, x, y } of CARDS) {
      const p =
        saved.positions[id] ??
        (x !== undefined && y !== undefined ? { x, y } : null)
      if (p) positions.current[id] = p
    }
    hadSavedCamera.current = saved.camera !== null
    camera.current = saved.camera ?? DEFAULT_CAMERA
    for (const item of CARDS) api.placeItem(item.id)
    api.placeNew()
    api.apply()

    let cancelled = false
    let fitFrame = 0
    if (!hadSavedCamera.current) {
      // Fit after fonts and layout settle so the bounds are real.
      const fit = () => {
        fitFrame = requestAnimationFrame(() => {
          fitFrame = requestAnimationFrame(() => {
            if (cancelled) return
            api.fitAll()
            firstFit.current = camera.current
          })
        })
      }
      if (document.fonts?.ready) document.fonts.ready.then(fit, fit)
      else fit()
    }

    // Block horizontal history swipes while the canvas is mounted.
    const html = document.documentElement
    const body = document.body
    const prevHtml = html.style.overscrollBehaviorX
    const prevBody = body.style.overscrollBehaviorX
    html.style.overscrollBehaviorX = "none"
    body.style.overscrollBehaviorX = "none"

    let suppressTimer: ReturnType<typeof setTimeout> | undefined
    const swallowClick = (e: MouseEvent) => {
      e.preventDefault()
      e.stopPropagation()
    }
    const suppressNextClick = () => {
      window.addEventListener("click", swallowClick, {
        capture: true,
        once: true,
      })
      window.addEventListener("auxclick", swallowClick, {
        capture: true,
        once: true,
      })
      clearTimeout(suppressTimer)
      suppressTimer = setTimeout(() => {
        window.removeEventListener("click", swallowClick, { capture: true })
        window.removeEventListener("auxclick", swallowClick, { capture: true })
      }, 0)
    }

    const startPan = (e: PointerEvent) => {
      gesture.current = {
        kind: "pan",
        pointerId: e.pointerId,
        sx: e.clientX,
        sy: e.clientY,
        origin: camera.current,
        moved: false,
      }
      try {
        viewport.setPointerCapture(e.pointerId)
      } catch {}
    }

    const startTouchGesture = () => {
      const [a, b] = [...touches.current.values()] as [Point, Point]
      if (gesture.current.kind === "item") {
        const g = gesture.current
        try {
          elements.current
            .get(g.id)
            ?.querySelector("[data-canvas-handle]")
            ?.releasePointerCapture(g.pointerId)
        } catch {}
        api.endGesture()
      }
      gesture.current = {
        kind: "touch",
        startMid: api.viewportPoint((a.x + b.x) / 2, (a.y + b.y) / 2),
        startDist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        origin: camera.current,
      }
    }

    // Explicit pans (Space + drag, middle button) win over everything inside
    // the canvas, so listen on window in the capture phase.
    const onWindowPointerDown = (e: PointerEvent) => {
      if (!viewport.contains(e.target as Node)) return
      if (e.pointerType === "touch") {
        touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        if (touches.current.size === 2) startTouchGesture()
        else if (
          touches.current.size === 1 &&
          (e.target === viewport || e.target === world)
        )
          startPan(e)
        return
      }
      // Space + drag, the middle button, or the editor's Hand tool.
      const explicit =
        e.button === 1 ||
        (e.button === 0 && (spaceHeld.current || canvasGestures.hand))
      if (explicit) {
        e.preventDefault()
        e.stopPropagation()
        startPan(e)
      } else if (
        e.button === 0 &&
        (e.target === viewport || e.target === world) &&
        // With the editor's Move tool, a drag here draws a selection box.
        !canvasGestures.marquee
      ) {
        startPan(e)
      }
    }
    // Middle-button autoscroll comes from mousedown.
    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault()
    }

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch" && touches.current.has(e.pointerId)) {
        touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      }
      const g = gesture.current
      if (g.kind === "pan" && e.pointerId === g.pointerId) {
        const dx = e.clientX - g.sx
        const dy = e.clientY - g.sy
        if (!g.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD) g.moved = true
        if (g.moved)
          api.setCamera({ ...g.origin, x: g.origin.x + dx, y: g.origin.y + dy })
      } else if (g.kind === "item" && e.pointerId === g.pointerId) {
        const z = camera.current.z
        if (
          !g.moved &&
          Math.hypot(e.clientX - g.sx, e.clientY - g.sy) <= DRAG_THRESHOLD
        )
          return
        g.moved = true
        positions.current[g.id] = {
          x: clampCoord(g.origin.x + (e.clientX - g.sx) / z),
          y: clampCoord(g.origin.y + (e.clientY - g.sy) / z),
        }
        api.placeItem(g.id)
      } else if (g.kind === "touch" && touches.current.size >= 2) {
        const [a, b] = [...touches.current.values()] as [Point, Point]
        const mid = api.viewportPoint((a.x + b.x) / 2, (a.y + b.y) / 2)
        const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
        const o = g.origin
        const z = clampZoom(o.z * (dist / g.startDist))
        const wx = (g.startMid.x - o.x) / o.z
        const wy = (g.startMid.y - o.y) / o.z
        api.setCamera({ x: mid.x - wx * z, y: mid.y - wy * z, z })
      }
    }

    const onPointerEnd = (e: PointerEvent) => {
      if (e.pointerType === "touch") touches.current.delete(e.pointerId)
      const g = gesture.current
      if (g.kind === "touch") {
        if (touches.current.size < 2) api.endGesture()
        return
      }
      if (
        (g.kind === "pan" || g.kind === "item") &&
        e.pointerId === g.pointerId
      ) {
        api.endGesture()
        // A drag isn't a click: not on what the pan started over, and not
        // on the card's name, where a click copies it.
        if (g.moved && e.type === "pointerup") suppressNextClick()
      }
    }

    const onWheel = (e: WheelEvent) => {
      const unit =
        e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? viewport.clientHeight : 1
      const dx = e.deltaX * unit
      const dy = e.deltaY * unit
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        const d = Math.max(-50, Math.min(50, dy))
        api.zoomAt(api.viewportPoint(e.clientX, e.clientY), Math.exp(-d * 0.01))
        return
      }
      if (canScroll(e.target, viewport, dx, dy)) return
      e.preventDefault()
      api.panBy(-dx, -dy)
    }

    // Safari trackpad pinch arrives as gesture events, not ctrl+wheel.
    let lastScale = 1
    type SafariGesture = Event & {
      scale: number
      clientX: number
      clientY: number
    }
    const onGestureStart = (e: Event) => {
      e.preventDefault()
      lastScale = 1
    }
    const onGestureChange = (e: Event) => {
      const g = e as SafariGesture
      e.preventDefault()
      api.zoomAt(api.viewportPoint(g.clientX, g.clientY), g.scale / lastScale)
      lastScale = g.scale
    }

    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key !== " " || e.repeat) return
      const active = document.activeElement
      const inCanvas =
        active === body || active === viewport || viewport.contains(active)
      if (!inCanvas || (active !== viewport && isInteractive(active))) return
      spaceHeld.current = true
      e.preventDefault()
    }
    const onWindowKeyUp = (e: KeyboardEvent) => {
      if (e.key === " ") spaceHeld.current = false
    }
    const releaseAll = () => {
      spaceHeld.current = false
      touches.current.clear()
      api.endGesture()
    }
    const onVisibility = () => {
      if (document.hidden) {
        releaseAll()
        api.save()
      }
    }
    const onPageHide = () => api.save()

    const onViewportKeyDown = (e: KeyboardEvent) => {
      if (e.target !== viewport || e.metaKey || e.ctrlKey || e.altKey) return
      const step = e.shiftKey ? PAN_STEP * 4 : PAN_STEP
      const actions: Record<string, () => void> = {
        ArrowLeft: () => api.panBy(step, 0),
        ArrowRight: () => api.panBy(-step, 0),
        ArrowUp: () => api.panBy(0, step),
        ArrowDown: () => api.panBy(0, -step),
        "+": () => api.zoomCentre(ZOOM_STEP),
        "=": () => api.zoomCentre(ZOOM_STEP),
        "-": () => api.zoomCentre(1 / ZOOM_STEP),
        "0": api.resetCamera,
        "1": api.fitAll,
      }
      const run = actions[e.key]
      if (run) {
        e.preventDefault()
        run()
      }
    }

    // Focus moving offscreen scrolls the viewport natively; turn that into a
    // camera move instead so the page itself never scrolls.
    const onScroll = () => {
      const { scrollLeft, scrollTop } = viewport
      if (!scrollLeft && !scrollTop) return
      viewport.scrollLeft = 0
      viewport.scrollTop = 0
      const c = camera.current
      camera.current = {
        ...c,
        x: clampCoord(c.x - scrollLeft),
        y: clampCoord(c.y - scrollTop),
      }
      if (frame.current) cancelAnimationFrame(frame.current)
      api.apply()
    }

    window.addEventListener("pointerdown", onWindowPointerDown, {
      capture: true,
    })
    viewport.addEventListener("mousedown", onMouseDown)
    viewport.addEventListener("pointermove", onPointerMove)
    viewport.addEventListener("pointerup", onPointerEnd)
    viewport.addEventListener("pointercancel", onPointerEnd)
    viewport.addEventListener("lostpointercapture", onPointerEnd)
    viewport.addEventListener("wheel", onWheel, { passive: false })
    viewport.addEventListener("gesturestart", onGestureStart)
    viewport.addEventListener("gesturechange", onGestureChange)
    viewport.addEventListener("keydown", onViewportKeyDown)
    viewport.addEventListener("scroll", onScroll)
    window.addEventListener("keydown", onWindowKeyDown)
    window.addEventListener("keyup", onWindowKeyUp)
    window.addEventListener("blur", releaseAll)
    window.addEventListener("pagehide", onPageHide)
    document.addEventListener("visibilitychange", onVisibility)

    return () => {
      cancelled = true
      cancelAnimationFrame(fitFrame)
      cancelAnimationFrame(frame.current)
      frame.current = 0
      clearTimeout(suppressTimer)
      clearTimeout(settleTimer.current)
      window.removeEventListener("click", swallowClick, { capture: true })
      window.removeEventListener("auxclick", swallowClick, { capture: true })
      window.removeEventListener("pointerdown", onWindowPointerDown, {
        capture: true,
      })
      viewport.removeEventListener("mousedown", onMouseDown)
      viewport.removeEventListener("pointermove", onPointerMove)
      viewport.removeEventListener("pointerup", onPointerEnd)
      viewport.removeEventListener("pointercancel", onPointerEnd)
      viewport.removeEventListener("lostpointercapture", onPointerEnd)
      viewport.removeEventListener("wheel", onWheel)
      viewport.removeEventListener("gesturestart", onGestureStart)
      viewport.removeEventListener("gesturechange", onGestureChange)
      viewport.removeEventListener("keydown", onViewportKeyDown)
      viewport.removeEventListener("scroll", onScroll)
      window.removeEventListener("keydown", onWindowKeyDown)
      window.removeEventListener("keyup", onWindowKeyUp)
      window.removeEventListener("blur", releaseAll)
      window.removeEventListener("pagehide", onPageHide)
      document.removeEventListener("visibilitychange", onVisibility)
      releaseAll()
      if (saveTimer.current) api.save()
      html.style.overscrollBehaviorX = prevHtml
      body.style.overscrollBehaviorX = prevBody
    }
  }, [api])

  // Cards shown later (View → Code cards on this page) may have no place yet.
  React.useEffect(() => api.placeNew(), [api, items])

  return (
    <div
      ref={viewportRef}
      tabIndex={0}
      role="region"
      aria-roledescription="canvas"
      aria-label="Canvas. Arrow keys pan, plus and minus zoom, 1 fits all, 0 resets the view. Hold Space and drag to pan."
      className="fixed inset-0 z-40 cursor-default touch-none overflow-hidden overscroll-none bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
    >
      <div
        ref={worldRef}
        data-canvas-world
        className="absolute top-0 left-0 size-0 origin-top-left"
        style={{ transform: "translate3d(0,0,0) scale(1)" }}
      >
        {items.map((item) => (
          <CanvasItemView
            key={item.id}
            item={item}
            controller={api.controller}
          />
        ))}
      </div>
      <p id={MOVE_HINT_ID} className="sr-only">
        Use the arrow keys to move. Hold Shift for larger steps.
      </p>
      <CanvasControls
        zoomLabelRef={zoomLabelRef}
        onZoomIn={() => api.zoomCentre(ZOOM_STEP)}
        onZoomOut={() => api.zoomCentre(1 / ZOOM_STEP)}
        onFit={api.fitAll}
        onReset={api.resetCamera}
        onZoomTo={api.zoomTo}
        onZoomSelection={() => {
          const r = selectionRect()
          if (r) api.fitRect(r)
        }}
      />
    </div>
  )
}

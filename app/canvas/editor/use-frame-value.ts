// Following the page as it moves — the camera, cards, the selection — with
// one shared animation-frame loop instead of one per overlay. A hook reads
// a value every frame and re-renders only when the value changes.

import * as React from "react"

const readers = new Set<() => void>()
let frame = 0

function tick() {
  readers.forEach((read) => read())
  frame = readers.size ? requestAnimationFrame(tick) : 0
}

function follow(read: () => void) {
  readers.add(read)
  if (!frame) frame = requestAnimationFrame(tick)
  return () => {
    readers.delete(read)
  }
}

/**
 * `read()` every animation frame; the component re-renders when its result
 * changes (compared as JSON). Null until the first frame. `deps` restart it.
 */
export function useFrameValue<T>(
  read: () => T,
  deps: React.DependencyList = []
): T | null {
  const [value, setValue] = React.useState<T | null>(null)
  const latest = React.useRef(read)
  React.useEffect(() => {
    latest.current = read
  })
  React.useEffect(() => {
    let last = ""
    return follow(() => {
      const next = latest.current()
      const sig = JSON.stringify(next)
      if (sig !== last) {
        last = sig
        setValue(next)
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restarts on the caller's deps only
  }, deps)
  return value
}

export type Rect = { x: number; y: number; width: number; height: number }

/** The box around several elements on screen, followed every frame. */
export function useTrackedRects(els: Element[]): Rect | null {
  return useFrameValue<Rect | null>(() => {
    const rects = els
      .filter((el) => el.isConnected)
      .map((el) => el.getBoundingClientRect())
    if (!rects.length) return null
    const x = Math.min(...rects.map((r) => r.left))
    const y = Math.min(...rects.map((r) => r.top))
    return {
      x,
      y,
      width: Math.max(...rects.map((r) => r.right)) - x,
      height: Math.max(...rects.map((r) => r.bottom)) - y,
    }
    // The reader is always the latest (useFrameValue), so no deps: a new
    // array each render must not restart the loop.
  })
}

/** An element's box on screen, followed every frame; null until measured. */
export function useTrackedRect(el: Element | null): Rect | null {
  return useFrameValue<Rect | null>(() => {
    if (!el?.isConnected) return null
    const r = el.getBoundingClientRect()
    return { x: r.x, y: r.y, width: r.width, height: r.height }
  }, [el])
}

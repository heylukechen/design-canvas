"use client"

import * as React from "react"

import { Alert, AlertTitle } from "@/components/ui/alert"

// A short notice above the tool bar: why something didn't happen (the
// selection can't be grouped, a store is full, storage wouldn't save).
// One at a time; it clears itself.

let text: string | null = null
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

/** Show `message` for a few seconds; null clears it. */
export function notify(message: string | null) {
  text = message
  clearTimeout(timer)
  if (message) timer = setTimeout(() => notify(null), 4000)
  listeners.forEach((fn) => fn())
}

const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function CanvasNotice() {
  const shown = React.useSyncExternalStore(
    subscribe,
    () => text,
    () => null
  )
  if (!shown) return null
  return (
    <Alert
      role="status"
      className="fixed bottom-16 left-1/2 z-[60] w-fit max-w-md -translate-x-1/2 shadow-md"
    >
      <AlertTitle>{shown}</AlertTitle>
    </Alert>
  )
}

"use client"

import * as React from "react"

import { snapGuides } from "./snap"
import { readCamera } from "./tools-store"

const none: never[] = []

/** The lines a snap caught, drawn in screen space over the canvas. */
export function SnapGuides() {
  const guides = React.useSyncExternalStore(
    snapGuides.subscribe,
    snapGuides.get,
    () => none
  )
  if (!guides.length) return null
  const cam = readCamera()
  return (
    <div className="pointer-events-none fixed inset-0 z-[46]" aria-hidden>
      {guides.map((g, i) => {
        const from = (g.axis === "x" ? cam.y : cam.x) + g.from * cam.z
        const to = (g.axis === "x" ? cam.y : cam.x) + g.to * cam.z
        const at = (g.axis === "x" ? cam.x : cam.y) + g.at * cam.z
        return (
          <div
            key={i}
            className="absolute bg-destructive"
            data-gap={g.label ? "" : undefined}
            style={
              g.axis === "x"
                ? {
                    left: Math.round(at),
                    top: from,
                    width: 1,
                    height: to - from,
                  }
                : {
                    top: Math.round(at),
                    left: from,
                    height: 1,
                    width: to - from,
                  }
            }
          >
            {g.label && (
              <span className="text-xs font-medium absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-sm bg-destructive px-1 text-destructive-foreground tabular-nums">
                {g.label}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

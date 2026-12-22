"use client"

import * as React from "react"

/**
 * One card or component that throws shows why, in its own place; the rest of
 * the canvas carries on.
 */
export class Boundary extends React.Component<
  { name: string; children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div role="alert" className="text-xs bg-card p-4 text-destructive">
        {this.props.name} couldn’t render: {this.state.error.message}
      </div>
    )
  }
}

/**
 * Spread onto a components/ui component the canvas itself draws in the world
 * (a card's title, a reference's tag). Those files carry source tags in dev,
 * and a tagged element there would be a layer of the design: listed in
 * Layers, selectable and exported.
 */
export const UNTAGGED = { "data-src": undefined, "data-layer": undefined }

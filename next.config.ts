import type { NextConfig } from "next"

import { withDesignCanvas } from "./app/canvas/tooling/with-design-canvas.cjs"

const nextConfig: NextConfig = {}

// The canvas's wiring: the source tags and the editor, in `next dev` only
// (NEXT_PUBLIC_CANVAS_EDITOR=1 keeps them in a build). See
// app/canvas/tooling/with-design-canvas.cjs.
export default withDesignCanvas(nextConfig)

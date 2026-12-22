import type { NextConfig } from "next"

import { withDesignCanvas } from "./app/canvas/tooling/with-design-canvas.cjs"

// `pnpm demo` (DEMO=1) writes the canvas to out/ as plain files, for any
// static host. The API routes are .ts files, so taking only .tsx leaves them
// out: they work in `next dev` alone. DEMO_BASE_PATH is the folder it's
// served from ("/design-canvas" on GitHub Pages).
const demo: NextConfig = {
  output: "export",
  basePath: process.env.DEMO_BASE_PATH || undefined,
  trailingSlash: true,
  pageExtensions: ["tsx"],
}

const nextConfig: NextConfig = process.env.DEMO === "1" ? demo : {}

// The canvas's wiring: the source tags and the editor, in `next dev` only
// (NEXT_PUBLIC_CANVAS_EDITOR=1 keeps them in a build). See
// app/canvas/tooling/with-design-canvas.cjs.
export default withDesignCanvas(nextConfig)

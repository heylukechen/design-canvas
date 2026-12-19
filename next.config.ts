import path from "node:path"

import type { NextConfig } from "next"

// The editor ships in every build. Build with NEXT_PUBLIC_CANVAS_EDITOR=0 to
// leave it out, element tags included: /canvas is then a read-only board.
const canvasEditor = process.env.NEXT_PUBLIC_CANVAS_EDITOR !== "0"
const tagLoader = path.join(
  process.cwd(),
  "app/canvas/tooling/source-tag-loader.cjs"
)

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_CANVAS_EDITOR: canvasEditor ? "1" : "0" },
  turbopack: {
    rules: canvasEditor
      ? {
          "*.tsx": [
            {
              // Canvas previews: data-src="file:line:col" on every element,
              // so a click on the canvas maps back to its source line.
              condition: { path: /app\/canvas\/previews\// },
              loaders: [tagLoader],
            },
            {
              // The components the previews are made of, so an edit inside
              // one names the component's own line. The canvas itself (its
              // viewport, each card's frame, the editor's UI) and API routes
              // stay untagged: only what's inside a card is content to edit.
              condition: {
                all: [
                  { not: "foreign" },
                  { path: /(^|\/)(app|components)\// },
                  { not: { path: /app\/canvas\/|app\/api\// } },
                ],
              },
              loaders: [tagLoader],
            },
          ],
        }
      : {},
  },
}

export default nextConfig

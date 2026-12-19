import type { Metadata } from "next"

import { CanvasHost } from "./canvas-host"
import { CanvasEditorLazy } from "./editor/canvas-editor-lazy"

export const metadata: Metadata = { title: "Canvas" }

export default function CanvasPage() {
  return (
    <>
      <CanvasHost />
      <CanvasEditorLazy />
    </>
  )
}

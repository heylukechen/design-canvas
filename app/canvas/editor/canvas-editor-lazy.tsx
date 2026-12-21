"use client"

import dynamic from "next/dynamic"

/**
 * The canvas editor, loaded after the page. It needs the data-src tags that
 * next.config.ts adds while NEXT_PUBLIC_CANVAS_EDITOR is on (in dev, or =1);
 * with it off, the import is dropped from the build.
 */
export const CanvasEditorLazy =
  process.env.NEXT_PUBLIC_CANVAS_EDITOR === "1"
    ? dynamic(() => import("./canvas-editor").then((m) => m.CanvasEditor), {
        ssr: false,
      })
    : () => null

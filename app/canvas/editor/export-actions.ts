// Export a layer as an image, from wherever the person asks: the Export
// section, the right-click menu, ⇧⌘C. Each says what it did in a notice.

import { editor } from "./editor-store"
import {
  exportName,
  exportPng,
  exportSvg,
  type ExportResult,
} from "./export-image"
import { notify } from "./notice"

export type ImageFormat = "png" | "svg"

/** The one selected layer, or a notice saying to select one. */
export function exportTarget() {
  const live = editor.live()
  if (live.length !== 1) {
    notify("Select one layer to export it as an image.")
    return null
  }
  return live[0]
}

const skippedNote = (n: number) =>
  n ? `, ${n} ${n === 1 ? "picture" : "pictures"} couldn't be included` : ""

const why = (e: unknown) =>
  e instanceof Error && e.message ? e.message : "the browser couldn't draw it"

/** Download the layer as `scale`× PNG or as SVG. */
export async function downloadImage(
  el: HTMLElement,
  scale: 1 | 2 | 3,
  format: ImageFormat
) {
  try {
    const result: ExportResult =
      format === "svg" ? await exportSvg(el) : await exportPng(el, scale)
    const name = `${exportName(el)}${format === "png" && scale > 1 ? `@${scale}x` : ""}.${format}`
    const url = URL.createObjectURL(result.blob)
    const a = document.createElement("a")
    a.href = url
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    const lowered =
      format === "png" && result.scale < scale
        ? ` (at ${result.scale}× — it would be too big)`
        : ""
    notify(`Downloaded ${name}${lowered}${skippedNote(result.skipped)}`)
  } catch (e) {
    notify(`Couldn't make the image: ${why(e)}.`)
  }
}

/** Copy the layer to the clipboard as a 2× PNG. */
export async function copyAsPng(el: HTMLElement, scale: 1 | 2 | 3 = 2) {
  let made: ExportResult | null = null
  try {
    // The clipboard write starts now, with the image still being drawn, so
    // it counts as part of the click or key press that asked for it.
    const image = exportPng(el, scale).then((r) => (made = r).blob)
    await navigator.clipboard.write([new ClipboardItem({ "image/png": image })])
    const r = made as ExportResult | null
    if (r)
      notify(
        `Copied as PNG · ${r.width} × ${r.height}${skippedNote(r.skipped)}`
      )
  } catch (e) {
    notify(`Couldn't copy the image: ${why(e)}.`)
  }
}

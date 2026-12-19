"use client"

// The properties panel's Export section, as Figma's: a scale, a format, and
// Export (download) or Copy (PNG to the clipboard) for the selected layer.

import { ClipboardCopy, Download, Loader2 } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"

import {
  copyAsPng,
  downloadImage,
  exportTarget,
  type ImageFormat,
} from "./export-actions"
import { editor } from "./editor-store"
import { Section, TokenSelect } from "./panel-fields"

const SCALES = ["1", "2", "3"].map((s) => ({ id: s, label: `${s}×` }))
const FORMATS = [
  { id: "png", label: "PNG" },
  { id: "svg", label: "SVG" },
]

export function ExportSection() {
  const [scale, setScale] = React.useState<"1" | "2" | "3">("2")
  const [format, setFormat] = React.useState<ImageFormat>("png")
  const [busy, setBusy] = React.useState<"export" | "copy" | null>(null)
  const one = editor.live().length === 1

  const run = async (kind: "export" | "copy") => {
    const el = exportTarget()
    if (!el) return
    setBusy(kind)
    try {
      if (kind === "copy") await copyAsPng(el, Number(scale) as 1 | 2 | 3)
      else await downloadImage(el, Number(scale) as 1 | 2 | 3, format)
    } finally {
      setBusy(null)
    }
  }

  return (
    <Section title="Export">
      {one ? (
        <>
          <TokenSelect
            label="Scale"
            value={format === "svg" ? "1" : scale}
            custom=""
            groups={[{ label: "Scale", items: SCALES }]}
            onChange={(id) => setScale(id as "1" | "2" | "3")}
          />
          <TokenSelect
            label="Format"
            value={format}
            custom=""
            groups={[{ label: "Format", items: FORMATS }]}
            onChange={(id) => setFormat(id as ImageFormat)}
          />
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              className="flex-1"
              disabled={busy !== null}
              onClick={() => void run("export")}
            >
              {busy === "export" ? (
                <Loader2 className="animate-spin" />
              ) : (
                <Download />
              )}
              Export
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="flex-1"
              disabled={busy !== null || format === "svg"}
              title={format === "svg" ? "Copy is for PNG" : "Copy as PNG (⇧⌘C)"}
              onClick={() => void run("copy")}
            >
              {busy === "copy" ? (
                <Loader2 className="animate-spin" />
              ) : (
                <ClipboardCopy />
              )}
              Copy
            </Button>
          </div>
        </>
      ) : (
        <span className="type-small text-muted-foreground">
          Select one layer to export it as an image.
        </span>
      )}
    </Section>
  )
}

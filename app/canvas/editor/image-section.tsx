"use client"

// The properties panel's section for a canvas image: size with an aspect
// lock, fit and crop position, opacity, border, shadow, and replacing the file.

import { ImageUp, Lock, LockOpen } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"

import { applyImageSize, replaceImage } from "./canvas-images"
import { type Option } from "./controls"
import { editor, srcOf } from "./editor-store"
import { IMAGE_SHADOWS, images } from "./images-store"
import { Section, SizeInput, TokenSelect } from "./panel-fields"

const FITS: Option[] = [
  { id: "cover", label: "Cover" },
  { id: "contain", label: "Contain" },
  { id: "100% 100%", label: "Stretch" },
]
const POSITIONS: { id: string; label: string; computed: string }[] = [
  { id: "center", label: "Centre", computed: "50% 50%" },
  { id: "top", label: "Top", computed: "50% 0%" },
  { id: "bottom", label: "Bottom", computed: "50% 100%" },
  { id: "left", label: "Left", computed: "0% 50%" },
  { id: "right", label: "Right", computed: "100% 50%" },
]
const OPACITIES = ["1", "0.9", "0.75", "0.5", "0.25"].map((v) => ({
  id: v,
  label: `${Math.round(Number(v) * 100)}%`,
}))
const BORDER_WIDTHS = ["0", "1", "2", "4"].map((v) => ({
  id: v,
  label: `${v}px`,
}))
const SHADOW_OPTIONS = (
  Object.keys(IMAGE_SHADOWS) as (keyof typeof IMAGE_SHADOWS)[]
).map((k) => ({
  id: k,
  label: k === "none" ? "None" : k.toUpperCase(),
}))

/** Size, fit, crop position, opacity, border, shadow and file of a canvas image. */
export function ImageSection({
  el,
  cs,
}: {
  el: HTMLElement
  cs: CSSStyleDeclaration
}) {
  React.useSyncExternalStore(images.subscribe, images.getVersion, () => 0)
  const [locked, setLocked] = React.useState(true)
  const id = el.getAttribute("data-canvas-image") ?? ""
  const img = images.list.find((x) => x.id === id)
  const src = srcOf(el)
  const w = el.offsetWidth
  const h = el.offsetHeight

  const set = (
    control: string,
    label: string,
    props: Record<string, string>,
    from: string,
    to: string
  ) => editor.apply(props, { control, label, from: () => from, to }, [el])
  const labelOf = (list: Option[], v: string) =>
    list.find((o) => o.id === v)?.label ?? v

  const fit = FITS.some((f) => f.id === cs.backgroundSize)
    ? cs.backgroundSize
    : ""
  const pos =
    POSITIONS.find((p) => p.computed === cs.backgroundPosition)?.id ?? ""
  const opacity =
    OPACITIES.find((o) => Number(o.id) === Number(cs.opacity))?.id ?? ""
  const border =
    BORDER_WIDTHS.find((b) => `${b.id}px` === cs.borderTopWidth)?.id ?? ""
  // Computed shadows come back reformatted, so read the last shadow edit.
  const shadow =
    editor.changes().find((r) => r.src === src && r.control === "img-shadow")
      ?.to ?? "none"

  const setSize = (nw: number, nh: number) => {
    if (nw > 0 && nh > 0 && (Math.round(nw) !== w || Math.round(nh) !== h))
      applyImageSize(el, nw, nh)
  }

  return (
    <Section title="Image">
      <div className="flex items-center gap-2">
        <SizeInput
          label="W"
          value={w}
          onCommit={(v) => setSize(v, locked ? (v * h) / w : h)}
        />
        <SizeInput
          label="H"
          value={h}
          onCommit={(v) => setSize(locked ? (v * w) / h : w, v)}
        />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={locked ? "Unlock aspect ratio" : "Lock aspect ratio"}
          aria-pressed={locked}
          title={locked ? "Aspect ratio locked" : "Aspect ratio free"}
          onClick={() => setLocked(!locked)}
        >
          {locked ? <Lock /> : <LockOpen />}
        </Button>
      </div>
      {img && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => setSize(w, (w * img.natH) / img.natW)}
        >
          Reset to the picture’s proportions
        </Button>
      )}
      <TokenSelect
        label="Fit"
        value={fit}
        custom={cs.backgroundSize}
        groups={[{ label: "Fit", items: FITS }]}
        onChange={(v) =>
          set(
            "img-fit",
            "Image fit",
            { "background-size": v },
            labelOf(FITS, fit) || cs.backgroundSize,
            labelOf(FITS, v)
          )
        }
      />
      {fit === "cover" && (
        <TokenSelect
          label="Crop"
          value={pos}
          custom={cs.backgroundPosition}
          groups={[{ label: "Crop", items: POSITIONS }]}
          onChange={(v) =>
            set(
              "img-position",
              "Image crop",
              { "background-position": v },
              labelOf(POSITIONS, pos) || cs.backgroundPosition,
              labelOf(POSITIONS, v)
            )
          }
        />
      )}
      <TokenSelect
        label="Opacity"
        value={opacity}
        custom={cs.opacity}
        groups={[{ label: "Opacity", items: OPACITIES }]}
        onChange={(v) =>
          set(
            "img-opacity",
            "Image opacity",
            { opacity: v },
            labelOf(OPACITIES, opacity),
            labelOf(OPACITIES, v)
          )
        }
      />
      <TokenSelect
        label="Border"
        value={border}
        custom={cs.borderTopWidth}
        groups={[{ label: "Border width", items: BORDER_WIDTHS }]}
        onChange={(v) =>
          set(
            "img-border",
            "Image border",
            {
              "border-width": `${v}px`,
              "border-style": v === "0" ? "none" : "solid",
            },
            `${border || cs.borderTopWidth}px`,
            `${v}px`
          )
        }
      />
      <TokenSelect
        label="Shadow"
        value={shadow}
        custom={shadow}
        groups={[{ label: "Shadow", items: SHADOW_OPTIONS }]}
        onChange={(v) =>
          set(
            "img-shadow",
            "Image shadow",
            { "box-shadow": IMAGE_SHADOWS[v as keyof typeof IMAGE_SHADOWS] },
            shadow,
            v
          )
        }
      />
      <div className="flex items-center gap-2">
        <span
          className="type-small min-w-0 flex-1 truncate text-muted-foreground"
          title={img?.name}
        >
          {img
            ? `${img.name} · ${img.natW} × ${img.natH} · ${Math.max(1, Math.round(img.bytes / 1024))} KB`
            : "Image"}
        </span>
        <Button variant="secondary" size="sm" onClick={() => replaceImage(el)}>
          <ImageUp />
          Replace
        </Button>
      </div>
    </Section>
  )
}

"use client"

// The properties panel's sections for what only canvas-made layers have:
// rotation, constraints (how a layer follows its frame when the frame is
// resized), and for a frame its size presets, clipping and column grid.

import * as React from "react"

import { ImageUp } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/lib/utils"

import { resizeFrameTo, selectWhenMounted, setIgnoreAuto } from "./arrange"
import { type CanvasComponent, components } from "./components-store"
import { customValue } from "./controls"
import { editor } from "./editor-store"
import { type Entity, entityOf, patch } from "./entities"
import { openStep } from "./placed-history"
import { SPACING } from "./tokens"
import { FRAME_PRESETS, type FramePreset, presetOf } from "./frame-presets"
import { images } from "./images-store"
import { libraryEntry, valueOf } from "../library"
import { SwapPicker } from "./swap-picker"
import { dropTarget } from "./nesting"
import type { PinH, PinV } from "./nest"
import { notify } from "./notice"
import { NumberField, Section, TokenSelect } from "./panel-fields"
import {
  type AutoLayout,
  type CanvasShape,
  type FillImage,
  type Grid,
  shapeSrc,
  shapes,
} from "./shapes-store"
import { type CanvasText, texts } from "./texts-store"
import { readCamera, tools } from "./tools-store"

const round = (n: number) => String(Math.round(n))

const H_OPTIONS: { id: PinH; label: string }[] = [
  { id: "left", label: "Left" },
  { id: "right", label: "Right" },
  { id: "both", label: "Left and right" },
  { id: "center", label: "Centre" },
  { id: "scale", label: "Scale" },
]
const V_OPTIONS: { id: PinV; label: string }[] = [
  { id: "top", label: "Top" },
  { id: "bottom", label: "Bottom" },
  { id: "both", label: "Top and bottom" },
  { id: "center", label: "Centre" },
  { id: "scale", label: "Scale" },
]

/** The generic Layout controls an auto layout frame has its own section for. */
export const AUTO_CONTROLS = [
  "direction",
  "align",
  "justify",
  "gap",
  "padding-x",
  "padding-y",
]

/** Whether `el` is a canvas frame with auto layout. */
export const hasAutoLayout = (el: HTMLElement) => {
  const e = entityOf(el)
  return e?.store === "shape" && !!(e.rec as CanvasShape).auto
}

const DEFAULT_GRID: Grid = { cols: 12, gutter: 16, margin: 16 }

/** Rotation, constraints and frame options for the selected layer, if it has them. */
export function PlacedExtras({ el }: { el: HTMLElement }) {
  React.useSyncExternalStore(shapes.subscribe, shapes.getVersion, () => 0)
  React.useSyncExternalStore(texts.subscribe, texts.getVersion, () => 0)
  React.useSyncExternalStore(images.subscribe, images.getVersion, () => 0)
  React.useSyncExternalStore(
    components.subscribe,
    components.getVersion,
    () => 0
  )
  const ent = entityOf(el)
  if (!ent || ent.store === "import") return null
  const rec = ent.rec
  const shape = ent.store === "shape" ? (ent.rec as CanvasShape) : null
  const parent = rec.parent ? shapes.get(rec.parent) : undefined
  // A layer in an auto layout flows; only one in a plain frame has constraints.
  const pinnable = !!parent && !parent.auto

  return (
    <>
      {ent.store === "component" && (
        <ComponentSection rec={rec as CanvasComponent} />
      )}
      {shape?.auto && <AutoSection frame={shape} el={el} />}
      {ent.store === "text" && <TextListSection rec={rec as CanvasText} />}
      {parent?.auto && <AutoChildSection ent={ent} />}
      {/* A limit means something where the layout sets the size. */}
      {(shape?.auto ||
        (parent?.auto && !rec.abs && (rec.fillX || rec.fillY))) && (
        <LimitsSection ent={ent} widthOnly={ent.store === "text"} />
      )}
      {shape && ["rect", "ellipse", "frame"].includes(shape.kind) && (
        <FillImageSection shape={shape} />
      )}
      {shape?.kind === "frame" && <FrameSection frame={shape} />}
      {shape?.kind !== "line" && (
        <Section title="Rotation">
          <NumberField
            wide
            signed
            prefix="°"
            label="Rotation"
            initial={round(rec.rot ?? 0)}
            onCommit={(v) => {
              const n = Number(v)
              if (Number.isFinite(n))
                patch(ent, { rot: n % 360 || undefined }, true)
            }}
          />
        </Section>
      )}
      {pinnable && (
        <Section title="Constraints">
          <TokenSelect
            label="Horizontal"
            value={rec.pin?.h ?? "left"}
            custom=""
            groups={[{ label: "Horizontal", items: H_OPTIONS }]}
            onChange={(id) =>
              patch(ent, { pin: { ...rec.pin, h: id as PinH } }, true)
            }
          />
          <TokenSelect
            label="Vertical"
            value={rec.pin?.v ?? "top"}
            custom=""
            groups={[{ label: "Vertical", items: V_OPTIONS }]}
            onChange={(id) =>
              patch(ent, { pin: { ...rec.pin, v: id as PinV } }, true)
            }
          />
        </Section>
      )}
    </>
  )
}

function FrameSection({ frame }: { frame: CanvasShape }) {
  const grid = frame.grid
  const setGrid = (next: Partial<Grid> | null) =>
    shapes.update(
      frame.id,
      {
        grid:
          next === null ? undefined : { ...(grid ?? DEFAULT_GRID), ...next },
      },
      true
    )
  const num = (v: string, min: number, max: number) => {
    const n = Math.round(Number(v))
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null
  }
  return (
    <Section title="Frame">
      {!frame.auto && (
        <TokenSelect
          label="Preset"
          value={presetOf(frame.w, frame.h)?.id ?? ""}
          custom={`${round(frame.w)} × ${round(frame.h)}`}
          groups={[
            {
              label: "Sizes",
              items: FRAME_PRESETS.map((p) => ({
                id: p.id,
                label: `${p.label} · ${p.w} × ${p.h}`,
              })),
            },
          ]}
          onChange={(id) => {
            const p = FRAME_PRESETS.find((x) => x.id === id)
            if (p) resizeFrameTo(frame.id, { w: p.w, h: p.h })
          }}
        />
      )}
      <label className="type-small flex items-center gap-2">
        <Checkbox
          checked={!!frame.clip}
          onCheckedChange={(v) =>
            shapes.update(
              frame.id,
              { clip: v === true ? true : undefined },
              true
            )
          }
        />
        Clip content
      </label>
      <label className="type-small flex items-center gap-2">
        <Checkbox
          checked={!!grid}
          onCheckedChange={(v) => setGrid(v === true ? {} : null)}
        />
        Layout grid
      </label>
      {grid && (
        <div className="grid grid-cols-3 gap-2">
          <NumberField
            wide
            prefix="#"
            label="Columns"
            initial={String(grid.cols)}
            onCommit={(v) => {
              const n = num(v, 1, 24)
              if (n !== null) setGrid({ cols: n })
            }}
          />
          <NumberField
            wide
            prefix="G"
            label="Gutter"
            initial={String(grid.gutter)}
            onCommit={(v) => {
              const n = num(v, 0, 400)
              if (n !== null) setGrid({ gutter: n })
            }}
          />
          <NumberField
            wide
            prefix="M"
            label="Margin"
            initial={String(grid.margin)}
            onCommit={(v) => {
              const n = num(v, 0, 400)
              if (n !== null) setGrid({ margin: n })
            }}
          />
        </div>
      )}
    </Section>
  )
}

/** A frame of this size, in the middle of the view (into the frame or card under it). */
export function addPresetFrame(p: FramePreset) {
  const cam = readCamera()
  const drop = dropTarget(
    window.innerWidth / 2 - (p.w * cam.z) / 2,
    window.innerHeight / 2 - (p.h * cam.z) / 2
  )
  const id = shapes.add({
    kind: "frame",
    ...drop,
    w: p.w,
    h: p.h,
    angle: 0,
    name: p.label,
  })
  tools.setDesignTool("select")
  if (id) selectWhenMounted([id])
}

/** With the Frame tool in hand and nothing selected: the sizes to start from. */
export function FramePresetList() {
  return (
    <div className="flex flex-col gap-2 p-3">
      <h3 className="type-overline text-muted-foreground">Frame</h3>
      <p className="type-small text-muted-foreground">
        Drag on the canvas to draw one, or start from a size:
      </p>
      {FRAME_PRESETS.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => addPresetFrame(p)}
          className="type-body-compact flex items-center justify-between rounded-md border border-border px-2 py-1.5 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          {p.label}
          <span className="type-small text-muted-foreground">
            {p.w} × {p.h}
          </span>
        </button>
      ))}
    </div>
  )
}

const ALIGNS: { id: NonNullable<AutoLayout["align"]>; label: string }[] = [
  { id: "start", label: "Start" },
  { id: "center", label: "Centre" },
  { id: "end", label: "End" },
  { id: "stretch", label: "Stretch" },
]
const JUSTIFIES: { id: NonNullable<AutoLayout["justify"]>; label: string }[] = [
  { id: "start", label: "Start" },
  { id: "center", label: "Centre" },
  { id: "end", label: "End" },
  { id: "between", label: "Space between" },
]

/** A spacing in px as a token pick (4 · 16px…), or a number of its own. */
function SpacingSelect({
  label,
  px,
  onChange,
  auto,
  onAuto,
}: {
  label: string
  px: number
  onChange: (px: number) => void
  /** Offer "Auto" first, and show it when `auto`. */
  auto?: boolean
  onAuto?: () => void
}) {
  return (
    <TokenSelect
      label={label}
      kind="length"
      value={
        auto
          ? "auto"
          : (SPACING.find((s) => parseFloat(s.value) === px)?.id ?? "")
      }
      custom={`${px}px`}
      groups={[
        {
          label,
          items: [
            ...(onAuto ? [{ id: "auto", label: "Auto" }] : []),
            ...SPACING.map((s) => ({ id: s.id, label: s.label })),
          ],
        },
      ]}
      onChange={(id) => {
        if (id === "auto") return onAuto?.()
        const own = customValue(id)
        const step = SPACING.find((s) => s.id === id)
        const n =
          own !== null ? Number(own) : step ? parseFloat(step.value) : NaN
        if (Number.isFinite(n)) onChange(n)
      }}
    />
  )
}

/**
 * An auto layout frame's own section: direction, gap, padding, alignment,
 * wrapping and whether each side hugs or is fixed. It replaces the generic
 * Layout controls (which would write a second, competing set of styles), and
 * the first change here clears any such edits already made.
 */
function AutoSection({ frame, el }: { frame: CanvasShape; el: HTMLElement }) {
  const auto = frame.auto!
  // Padding one side at a time: open when any side has been set on its own.
  const [eachSide, setEach] = React.useState<boolean | undefined>()
  const each =
    eachSide ??
    [auto.pt, auto.pr, auto.pb, auto.pl].some((v) => v !== undefined)
  const set = (
    next: Partial<AutoLayout>,
    size?: { w?: number; h?: number }
  ) => {
    const stale = editor
      .changes()
      .filter(
        (r) => r.src === shapeSrc(frame.id) && AUTO_CONTROLS.includes(r.control)
      )
    const release = openStep()
    editor.batch(() => {
      for (const r of stale) editor.revert(r)
      shapes.update(frame.id, { auto: { ...auto, ...next }, ...size }, true)
      release()
    })
  }
  return (
    <Section title="Auto layout">
      <TokenSelect
        label="Direction"
        value={auto.dir}
        custom=""
        groups={[
          {
            label: "Direction",
            items: [
              { id: "row", label: "Horizontal" },
              { id: "column", label: "Vertical" },
            ],
          },
        ]}
        onChange={(id) => set({ dir: id as AutoLayout["dir"] })}
      />
      <SpacingSelect
        label="Gap"
        px={auto.gap}
        // Auto spreads the layers over the frame: space between.
        auto={auto.justify === "between"}
        onAuto={() => set({ justify: "between" })}
        onChange={(gap) =>
          set({
            gap,
            justify: auto.justify === "between" ? "start" : auto.justify,
          })
        }
      />
      {each ? (
        <>
          {(
            [
              ["pt", "Top", auto.pt ?? auto.py ?? auto.pad],
              ["pr", "Right", auto.pr ?? auto.px ?? auto.pad],
              ["pb", "Bottom", auto.pb ?? auto.py ?? auto.pad],
              ["pl", "Left", auto.pl ?? auto.px ?? auto.pad],
            ] as const
          ).map(([key, label, value]) => (
            <SpacingSelect
              key={key}
              label={`Padding ${label.toLowerCase()}`}
              px={value}
              onChange={(px) => set({ [key]: px })}
            />
          ))}
        </>
      ) : (
        <>
          <SpacingSelect
            label="Padding X"
            px={auto.px ?? auto.pad}
            // Setting both sides together clears the two on their own.
            onChange={(px) => set({ px, pl: undefined, pr: undefined })}
          />
          <SpacingSelect
            label="Padding Y"
            px={auto.py ?? auto.pad}
            onChange={(py) => set({ py, pt: undefined, pb: undefined })}
          />
        </>
      )}
      <button
        type="button"
        aria-pressed={each}
        onClick={() => setEach(!each)}
        className={cn(
          "type-small ml-[80px] w-fit rounded-md px-2 py-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
          each
            ? "bg-brand-tint text-brand-tint-ink"
            : "text-muted-foreground hover:bg-muted hover:text-foreground"
        )}
      >
        Each side
      </button>
      <TokenSelect
        label="Align"
        value={auto.align ?? "start"}
        custom=""
        groups={[{ label: "Align", items: ALIGNS }]}
        onChange={(id) => set({ align: id as AutoLayout["align"] })}
      />
      <TokenSelect
        label="Justify"
        value={auto.justify ?? "start"}
        custom=""
        groups={[{ label: "Justify", items: JUSTIFIES }]}
        onChange={(id) => set({ justify: id as AutoLayout["justify"] })}
      />
      <label className="type-small flex items-center gap-2">
        <Checkbox
          checked={!!auto.wrap}
          onCheckedChange={(v) => set({ wrap: v === true ? true : undefined })}
        />
        Wrap
      </label>
      {(["W", "H"] as const).map((axis) => {
        const key = axis === "W" ? "sizeW" : "sizeH"
        return (
          <TokenSelect
            key={axis}
            label={axis === "W" ? "Width" : "Height"}
            value={auto[key] ?? "hug"}
            custom=""
            groups={[
              {
                label: axis,
                items: [
                  { id: "hug", label: "Hug contents" },
                  { id: "fixed", label: "Fixed" },
                ],
              },
            ]}
            // Fixed starts from the size it has now.
            onChange={(id) =>
              set(
                { [key]: id as "hug" | "fixed" },
                id === "fixed"
                  ? axis === "W"
                    ? { w: Math.round(el.offsetWidth) }
                    : { h: Math.round(el.offsetHeight) }
                  : undefined
              )
            }
          />
        )
      })}
    </Section>
  )
}

/** A layer in an auto layout: fill the room it gives, or leave the layout. */
function AutoChildSection({ ent }: { ent: Entity }) {
  const rec = ent.rec
  const fill = (key: "fillX" | "fillY", on: boolean) =>
    patch(ent, { [key]: on || undefined }, true)
  const fills = (key: "fillX" | "fillY", label: string) => (
    <TokenSelect
      label={label}
      value={rec[key] ? "fill" : "fixed"}
      custom=""
      groups={[
        {
          label,
          items: [
            { id: "fixed", label: "Fixed" },
            { id: "fill", label: "Fill container" },
          ],
        },
      ]}
      onChange={(id) => fill(key, id === "fill")}
    />
  )
  // Only shapes and texts can fill (a text only across); in the flow, not out.
  const sizes = ent.store === "shape" || ent.store === "text"
  return (
    <Section title="In auto layout">
      {sizes && !rec.abs && fills("fillX", "Width")}
      {ent.store === "shape" && !rec.abs && fills("fillY", "Height")}
      <label className="type-small flex items-center gap-2">
        <Checkbox
          checked={!!rec.abs}
          onCheckedChange={(v) => setIgnoreAuto(ent, v === true)}
        />
        Ignore auto layout
      </label>
    </Section>
  )
}

/** A placed component's props, as the library describes them. */
function ComponentSection({ rec }: { rec: CanvasComponent }) {
  const entry = libraryEntry(rec.kind)
  if (!entry)
    return (
      <Section title="Component">
        <span className="type-small text-muted-foreground">
          “{rec.kind}” isn’t in the library any more.
        </span>
      </Section>
    )
  const set = (name: string, value: string | boolean) =>
    components.update(rec.id, { props: { ...rec.props, [name]: value } }, true)
  return (
    <Section title={entry.name}>
      <SwapPicker id={rec.id} kind={rec.kind} props={rec.props} />
      {rec.zoom && (
        <div className="type-small flex items-center justify-between text-muted-foreground">
          <span>Scaled {Math.round(rec.zoom * 100) / 100}×</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              components.update(
                rec.id,
                {
                  zoom: undefined,
                  ...(rec.w ? { w: Math.max(1, rec.w / rec.zoom!) } : {}),
                },
                true
              )
            }
          >
            Reset size
          </Button>
        </div>
      )}
      {entry.props.map((def) => {
        const value = valueOf(def, rec.props)
        if (def.type === "enum")
          return (
            <TokenSelect
              key={def.name}
              label={def.label}
              value={String(value)}
              custom=""
              groups={[
                {
                  label: def.label,
                  items: def.options.map((o) => ({ id: o, label: o })),
                },
              ]}
              onChange={(id) => set(def.name, id)}
            />
          )
        if (def.type === "boolean")
          return (
            <label
              key={def.name}
              className="type-small flex items-center gap-2"
            >
              <Checkbox
                checked={value === true}
                onCheckedChange={(v) => set(def.name, v === true)}
              />
              {def.label}
            </label>
          )
        return (
          <PropText
            key={def.name}
            label={def.label}
            value={String(value)}
            onCommit={(v) => set(def.name, v)}
          />
        )
      })}
      <span className="type-small text-muted-foreground">
        From {entry.importFrom}
      </span>
    </Section>
  )
}

/** A text prop: commits on Enter or when you click away. */
export function PropText({
  label,
  value,
  onCommit,
}: {
  label: string
  value: string
  onCommit: (v: string) => void
}) {
  const [draft, setDraft] = React.useState(value)
  const [shown, setShown] = React.useState(value)
  if (shown !== value) {
    setShown(value)
    setDraft(value)
  }
  const commit = () => draft !== value && onCommit(draft.slice(0, 300))
  return (
    <label className="grid grid-cols-[72px_1fr] items-center gap-2">
      <span className="type-small text-muted-foreground">{label}</span>
      <input
        value={draft}
        maxLength={300}
        aria-label={label}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit()
          if (e.key === "Escape") setDraft(value)
        }}
        className="type-small h-8 min-w-0 rounded-md border border-border bg-transparent px-2 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      />
    </label>
  )
}

/** Min and max size, for a size the auto layout sets. 0 means no limit. */
function LimitsSection({
  ent,
  widthOnly,
}: {
  ent: Entity
  widthOnly: boolean
}) {
  const rec = ent.rec
  const field = (
    key: "minW" | "maxW" | "minH" | "maxH",
    prefix: string,
    label: string
  ) => (
    <NumberField
      key={key}
      wide
      prefix={prefix}
      label={`${label} (0 for none)`}
      initial={rec[key] ? round(rec[key]!) : "0"}
      onCommit={(v) => {
        const n = Math.round(Number(v))
        if (Number.isFinite(n) && n >= 0)
          patch(ent, { [key]: n > 0 ? Math.min(n, 20000) : undefined }, true)
      }}
    />
  )
  return (
    <Section title="Limits">
      <div className="grid grid-cols-2 gap-2">
        {field("minW", "↔", "Min width")}
        {field("maxW", "⇔", "Max width")}
        {!widthOnly && field("minH", "↕", "Min height")}
        {!widthOnly && field("maxH", "⇕", "Max height")}
      </div>
    </Section>
  )
}

const FITS = [
  { id: "cover", label: "Cover" },
  { id: "contain", label: "Contain" },
]

/** A picture as the fill of a rectangle, ellipse or frame. */
function FillImageSection({ shape }: { shape: CanvasShape }) {
  const input = React.useRef<HTMLInputElement>(null)
  const fill = shape.fillImage
  const choose = async (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith("image/"))
      return notify("That file isn't a picture.")
    try {
      const stored = await images.storeFile(file, file.name)
      shapes.update(
        shape.id,
        {
          fillImage: {
            file: stored.id,
            name: stored.name,
            fit: fill?.fit ?? "cover",
          },
        },
        true
      )
    } catch {
      notify("Couldn't read that picture.")
    }
  }
  return (
    <Section title="Fill image">
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          void choose(e.target.files?.[0])
          e.target.value = ""
        }}
      />
      {fill ? (
        <>
          <span
            className="type-small truncate text-muted-foreground"
            title={fill.name}
          >
            {fill.name}
          </span>
          <TokenSelect
            label="Fit"
            value={fill.fit}
            custom=""
            groups={[{ label: "Fit", items: FITS }]}
            onChange={(id) =>
              shapes.update(
                shape.id,
                { fillImage: { ...fill, fit: id as FillImage["fit"] } },
                true
              )
            }
          />
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => input.current?.click()}
            >
              Replace
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                shapes.update(shape.id, { fillImage: undefined }, true)
              }
            >
              Remove
            </Button>
          </div>
        </>
      ) : (
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() => input.current?.click()}
        >
          <ImageUp />
          Choose image…
        </Button>
      )}
    </Section>
  )
}

const LISTS = [
  { id: "none", label: "None" },
  { id: "bullet", label: "Bulleted" },
  { id: "number", label: "Numbered" },
]

/** A text's lines as a bulleted or numbered list. */
function TextListSection({ rec }: { rec: CanvasText }) {
  return (
    <Section title="List">
      <TokenSelect
        label="Style"
        value={rec.list ?? "none"}
        custom=""
        groups={[{ label: "List", items: LISTS }]}
        onChange={(id) =>
          texts.update(
            rec.id,
            { list: id === "none" ? undefined : (id as CanvasText["list"]) },
            true
          )
        }
      />
      <span className="type-small text-muted-foreground">
        Each line is an item: ⇧Enter adds one while typing.
      </span>
    </Section>
  )
}

"use client"

// The properties panel's building blocks: sections and rows, the token
// picker with its swatches and custom value, and the number fields. Shared by
// the panel's sections (properties-panel, position-size, image-section).

import * as React from "react"

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"

import { customId, validCustom, type CustomKind, type Group } from "./controls"

export function Section({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="type-overline text-muted-foreground">{title}</h3>
      {children}
    </section>
  )
}

export function Row({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="grid grid-cols-[72px_1fr] items-center gap-2">
      <span className="type-small text-muted-foreground">{label}</span>
      {children}
    </div>
  )
}

const CUSTOM = "__custom"

/** A token picker. An unmatched current value shows as "custom · <value>". */
export function TokenSelect({
  label,
  value,
  custom,
  groups,
  kind,
  onChange,
}: {
  label: string
  value: string
  custom: string
  groups: Group[]
  /** Offer a value of the designer's own beside the tokens. */
  kind?: CustomKind
  onChange: (id: string) => void
}) {
  // Radix only renders a selected item's text, so an unmatched value gets a
  // hidden item of its own rather than a placeholder.
  const customField = kind && (
    <CustomInput
      kind={kind}
      current={custom}
      label={label}
      onCommit={(v) => onChange(customId(v))}
    />
  )
  return (
    <>
      <Row label={label}>
        <div className="flex min-w-0 items-center gap-1.5">
          {/* Sizes lead with the number, as in Figma; tokens sit beside. */}
          {kind === "length" && customField}
          <Select value={value || CUSTOM} onValueChange={onChange}>
            <SelectTrigger size="sm" className="w-full min-w-0 flex-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-80">
              {!value && (
                <SelectItem value={CUSTOM} disabled className="hidden">
                  <OptionText
                    label={`custom · ${custom}`}
                    swatch={kind === "color" ? custom : undefined}
                    muted
                  />
                </SelectItem>
              )}
              {groups.map((g) => (
                <SelectGroup key={g.label}>
                  {groups.length > 1 && <SelectLabel>{g.label}</SelectLabel>}
                  {g.items.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      <OptionText
                        label={o.label}
                        swatch={
                          o.swatch ?? (kind === "color" ? "none" : undefined)
                        }
                      />
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          {/* Size and weight take a row of their own; the rest sit beside. */}
          {kind === "color" && customField}
        </div>
      </Row>
      {kind === "type" && <Row label="Size">{customField}</Row>}
    </>
  )
}

/**
 * An option's text with its colour swatch. Radix wraps item content in an
 * inline span, where a bare span has no size: the row is its own flex box.
 */
export function OptionText({
  label,
  swatch,
  muted,
}: {
  label: string
  swatch?: string
  muted?: boolean
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      {swatch && (
        <span
          aria-hidden
          className={cn(
            "inline-block size-3.5 shrink-0 rounded-sm border border-border",
            // "none": a crossed-out swatch, so no-colour reads as a choice.
            swatch === "none" &&
              "bg-[linear-gradient(135deg,transparent_45%,var(--destructive)_45%,var(--destructive)_55%,transparent_55%)]"
          )}
          style={swatch === "none" ? undefined : { background: swatch }}
        />
      )}
      <span className={cn("truncate", muted && "text-muted-foreground")}>
        {label}
      </span>
    </span>
  )
}

/** "rgb(48, 49, 61)" → "#30313d", for the colour picker. */
function toHex(color: string) {
  const m = color.match(/\d+(\.\d+)?/g)
  if (!m || m.length < 3) return "#000000"
  return (
    "#" +
    m
      .slice(0, 3)
      .map((n) => Math.round(+n).toString(16).padStart(2, "0"))
      .join("")
  )
}

/**
 * A value outside the design system: any colour, any px, or a size and
 * weight. Applied on pick (colour), Enter or leaving the field; marked
 * "custom" in the change list so the export says it isn't a token.
 */
export function CustomInput({
  kind,
  current,
  label,
  onCommit,
}: {
  kind: CustomKind
  current: string
  label: string
  onCommit: (value: string) => void
}) {
  const color = React.useRef<HTMLInputElement>(null)
  // The picker's "change" fires once it closes; "input" would add a change
  // record for every step of the drag.
  React.useEffect(() => {
    const el = color.current
    if (!el) return
    const onChange = () => validCustom("color", el.value) && onCommit(el.value)
    el.addEventListener("change", onChange)
    return () => el.removeEventListener("change", onChange)
  }, [onCommit])

  if (kind === "color") {
    return (
      <label
        title={`Custom ${label.toLowerCase()}: any colour`}
        className="relative flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border hover:bg-muted"
      >
        <span
          aria-hidden
          className="size-4 rounded-sm border border-border bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)]"
        />
        <input
          ref={color}
          type="color"
          aria-label={`Custom ${label.toLowerCase()}`}
          defaultValue={toHex(current)}
          key={current}
          className="absolute inset-0 cursor-pointer opacity-0"
        />
      </label>
    )
  }
  if (kind === "length") {
    return (
      <NumberField
        label={`Custom ${label.toLowerCase()} in px`}
        // Rounded-full reads back as the browser's clamp (~1.7e7px).
        initial={String(Math.min(9999, Math.round(parseFloat(current) || 0)))}
        suffix="px"
        onCommit={(v) => validCustom("length", v) && onCommit(v)}
      />
    )
  }
  const [size = "16", weight = "400"] = current
    .replace(/px/g, "")
    .split("/")
    .map((s) => s.trim())
  return (
    <div className="flex items-center gap-1.5">
      <NumberField
        label="Custom font size in px"
        initial={size}
        suffix="px"
        onCommit={(v) =>
          validCustom("type", `${v}/${weight}`) && onCommit(`${v}/${weight}`)
        }
      />
      <NumberField
        label="Custom font weight"
        initial={weight}
        step={100}
        onCommit={(v) =>
          validCustom("type", `${size}/${v}`) && onCommit(`${size}/${v}`)
        }
      />
    </div>
  )
}

export function NumberField({
  label,
  initial,
  prefix,
  suffix,
  step = 1,
  signed,
  wide,
  onCommit,
}: {
  label: string
  initial: string
  /** A letter inside the field, as Figma's X, Y, W, H. */
  prefix?: string
  suffix?: string
  step?: number
  /** Allows negatives (positions). */
  signed?: boolean
  /** Fills its row instead of sitting beside a dropdown. */
  wide?: boolean
  onCommit: (value: string) => void
}) {
  const [draft, setDraft] = React.useState(initial)
  // A new selection or an applied value shows its own number.
  const [shown, setShown] = React.useState(initial)
  if (shown !== initial) {
    setShown(initial)
    setDraft(initial)
  }
  const commit = () => {
    if (draft !== initial && draft.trim()) onCommit(draft.trim())
  }
  return (
    <label
      title={label}
      className={cn(
        "flex h-8 shrink-0 items-center gap-1 rounded-md border border-border px-1.5 focus-within:ring-2 focus-within:ring-ring/50",
        wide ? "min-w-0 flex-1" : "w-16"
      )}
    >
      {prefix && (
        <span className="type-label-2xs w-3 text-muted-foreground">
          {prefix}
        </span>
      )}
      <input
        type="number"
        inputMode="decimal"
        aria-label={label}
        step={step}
        min={signed ? undefined : 0}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit()
          if (e.key === "Escape") setDraft(initial)
        }}
        className="type-small w-full min-w-0 [appearance:textfield] bg-transparent outline-none [&::-webkit-inner-spin-button]:appearance-none"
      />
      {suffix && (
        <span className="type-small text-muted-foreground">{suffix}</span>
      )}
    </label>
  )
}

/** A px field that commits on Enter or blur. */
export function SizeInput({
  label,
  value,
  onCommit,
}: {
  label: string
  value: number
  onCommit: (v: number) => void
}) {
  const [draft, setDraft] = React.useState<string | null>(null)
  const commit = () => {
    const v = Number(draft)
    setDraft(null)
    if (draft !== null && Number.isFinite(v) && v >= 8 && v <= 4000) onCommit(v)
  }
  return (
    <label className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md border border-border px-2 py-1 focus-within:ring-2 focus-within:ring-ring/50">
      <span className="type-small text-muted-foreground">{label}</span>
      <input
        inputMode="numeric"
        aria-label={label === "W" ? "Width" : "Height"}
        className="type-body-compact min-w-0 flex-1 bg-transparent tabular-nums outline-none"
        value={draft ?? String(Math.round(value))}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur()
          if (e.key === "Escape") {
            setDraft(null)
            e.currentTarget.blur()
          }
        }}
      />
    </label>
  )
}

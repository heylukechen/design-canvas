"use client"

// The properties panel's building blocks: sections and rows, the token
// picker with its swatches and custom value, and the number fields. Shared by
// the panel's sections (properties-panel, position-size, image-section).

import { Pipette, Search } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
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
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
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
      <span className="text-xs text-muted-foreground">{label}</span>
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
  action,
  onChange,
}: {
  label: string
  value: string
  custom: string
  groups: Group[]
  /** A small button at the end of the row ("Each side"). */
  action?: React.ReactNode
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
          {/* A length is one field, as in Figma: the number, then its token
              (nothing when it has none), which opens the rest. */}
          <Select value={value || CUSTOM} onValueChange={onChange}>
            {kind === "length" ? (
              <InputGroup className="min-w-0 flex-1">
                {customField}
                <InputGroupAddon align="inline-end" className="pr-1">
                  <SelectTrigger
                    size="sm"
                    aria-label={`${label} token`}
                    title={value ? `Token: ${value}` : "Pick a token"}
                    className="gap-1 border-0 px-1 text-xs data-[size=sm]:h-6 dark:bg-transparent"
                  >
                    <span className="max-w-20 truncate">{value}</span>
                  </SelectTrigger>
                </InputGroupAddon>
              </InputGroup>
            ) : (
              <SelectTrigger
                aria-label={label}
                className="w-full min-w-0 flex-1"
              >
                <SelectValue />
              </SelectTrigger>
            )}
            {/* The default lines up with a SelectValue, which a length's
                trigger doesn't have. */}
            <SelectContent
              className="max-h-80"
              position={kind === "length" ? "popper" : "item-aligned"}
              align={kind === "length" ? "end" : "center"}
            >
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
          {action}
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
      <Button asChild variant="outline" size="icon">
        <label
          title={`Custom ${label.toLowerCase()}: any colour`}
          className="relative"
        >
          <Pipette aria-hidden />
          <input
            ref={color}
            type="color"
            aria-label={`Custom ${label.toLowerCase()}`}
            defaultValue={toHex(current)}
            key={current}
            className="absolute inset-0 size-full opacity-0"
          />
        </label>
      </Button>
    )
  }
  if (kind === "length") {
    return (
      <NumberField
        label={`Custom ${label.toLowerCase()} in px`}
        // Rounded-full reads back as the browser's clamp (~1.7e7px).
        initial={String(Math.min(9999, Math.round(parseFloat(current) || 0)))}
        suffix="px"
        bare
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
  bare,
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
  /** Part of a larger InputGroup, which draws the border. */
  bare?: boolean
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
  const field = (
    <>
      {prefix && (
        <InputGroupAddon>
          <InputGroupText className="text-xs">{prefix}</InputGroupText>
        </InputGroupAddon>
      )}
      <InputGroupInput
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
        className="[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
      {suffix && (
        <InputGroupAddon align="inline-end">
          <InputGroupText className="text-xs">{suffix}</InputGroupText>
        </InputGroupAddon>
      )}
    </>
  )
  if (bare) return field
  return (
    <InputGroup
      title={label}
      className={wide ? "min-w-0 flex-1" : "w-20 shrink-0"}
    >
      {field}
    </InputGroup>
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
    <InputGroup className="min-w-0 flex-1">
      <InputGroupAddon>
        <InputGroupText className="text-xs">{label}</InputGroupText>
      </InputGroupAddon>
      <InputGroupInput
        inputMode="numeric"
        aria-label={label === "W" ? "Width" : "Height"}
        className="tabular-nums"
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
    </InputGroup>
  )
}

/** A checkbox with its words beside it. */
export function CheckField({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <Label className="font-normal">
      <Checkbox
        checked={checked}
        onCheckedChange={(v) => onChange(v === true)}
      />
      {label}
    </Label>
  )
}

/** The search box at the top of a list. */
export function SearchField({
  className,
  ...props
}: React.ComponentProps<"input">) {
  return (
    <InputGroup className={cn("w-auto shrink-0", className)}>
      <InputGroupAddon>
        <Search aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        className="[&::-webkit-search-cancel-button]:appearance-none"
        {...props}
      />
    </InputGroup>
  )
}

/** A name typed over in place: Enter or leaving keeps it, Esc doesn't. */
export function RenameInput({
  value,
  label,
  className,
  style,
  onRename,
  onCancel,
}: {
  value: string
  label: string
  className?: string
  style?: React.CSSProperties
  onRename: (name: string) => void
  onCancel: () => void
}) {
  return (
    <Input
      autoFocus
      defaultValue={value}
      aria-label={label}
      maxLength={60}
      onFocus={(e) => e.currentTarget.select()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onBlur={(e) => onRename(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") onRename(e.currentTarget.value)
        if (e.key === "Escape") onCancel()
      }}
      className={cn("h-6 bg-background px-1 dark:bg-background", className)}
      style={style}
    />
  )
}

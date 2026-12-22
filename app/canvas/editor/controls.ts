// The editor's property controls: what each one reads from an element, the
// token options it offers, and the CSS a pick sets.

import { APP_SHADOWS, COLORS, RADII, SPACING, TYPE } from "./tokens"

// Resolve token variables to computed colours with one hidden probe, so the
// panel can say which token an element already uses in the current theme.
let probe: HTMLSpanElement | null = null
function resolveColor(cssVar: string) {
  if (!probe) {
    probe = document.createElement("span")
    probe.style.display = "none"
    document.body.appendChild(probe)
  }
  probe.style.color = `var(${cssVar})`
  return getComputedStyle(probe).color
}

const TRANSPARENT = new Set(["rgba(0, 0, 0, 0)", "transparent"])
const px = (v: string) => Math.round(parseFloat(v) * 100) / 100
// Browsers report rounded-full's 9999px as the clamped maximum (~1.7e7px).
const stepPx = (v: string) => Math.min(px(v), 9999)

export type Option = { id: string; label: string; swatch?: string }
/** What a control takes beside its tokens: a colour, a length, a type size. */
export type CustomKind = "color" | "length" | "type"

// A value outside the tokens is the option id "custom:<value>", checked
// here; its CSS is the value itself. #rrggbb, px, and "size/weight".
const CUSTOM = "custom:"
export const customId = (value: string) => CUSTOM + value
export const customValue = (id: string) =>
  id.startsWith(CUSTOM) ? id.slice(CUSTOM.length) : null
const HEX = /^#[0-9a-f]{6}$/i
export function validCustom(kind: CustomKind, v: string) {
  if (kind === "color") return HEX.test(v)
  if (kind === "length") return /^\d{1,3}(\.\d{1,2})?$/.test(v)
  const [size, weight] = v.split("/")
  return (
    /^\d{1,3}(\.\d)?$/.test(size ?? "") &&
    Number(size) >= 1 &&
    /^[1-9]00$/.test(weight ?? "")
  )
}
const customLabel = (kind: CustomKind | undefined, v: string) =>
  kind === "length"
    ? `custom · ${v}px`
    : kind === "type"
      ? `custom · ${v.split("/")[0]}px / ${v.split("/")[1]}`
      : `custom · ${v}`
export type Group = { label: string; items: Option[] }
/** What an element has now: a token id, or "" with the raw value. */
export type Reading = { id: string; custom: string }

/**
 * One panel control. `read` says which option an element uses now; `css`
 * turns a picked option into the properties it sets. The same reading gives
 * the "from" of a change record, so the change list and export match the panel.
 */
export type Control = {
  control: string
  section: string
  label: string
  groups: Group[]
  read: (el: HTMLElement, cs: CSSStyleDeclaration) => Reading
  css: (id: string) => Record<string, string>
  show?: (cs: CSSStyleDeclaration, el: HTMLElement) => boolean
  /** Takes values outside the tokens too (option ids from customId). */
  custom?: CustomKind
  /** What the change is called under Changes, when the label alone won't do. */
  name?: string
  /** A combined control (Padding X) and the controls for each of its sides. */
  sides?: string[]
  /** A side's control: the combined control it's one side of. */
  of?: string
  /** Picking this clears the saved edits of these controls (they set the same properties). */
  overrides?: string[]
}

const COLOR_GROUPS: Group[] = [...new Set(COLORS.map((c) => c.group))].map(
  (group) => ({
    label: group,
    items: COLORS.filter((c) => c.group === group).map((c) => ({
      id: c.id,
      label: c.label,
      swatch: `var(${c.cssVar})`,
    })),
  })
)
const NONE: Group = { label: "None", items: [{ id: "none", label: "none" }] }

function colorControl(
  control: string,
  section: string,
  prop: string,
  computed: (cs: CSSStyleDeclaration) => string,
  opts: { allowNone?: boolean; show?: Control["show"] } = {}
): Control {
  return {
    control,
    section,
    label: "Colour",
    groups: opts.allowNone ? [NONE, ...COLOR_GROUPS] : COLOR_GROUPS,
    show: opts.show,
    custom: "color",
    read: (el, cs) => {
      const value = computed(cs)
      // Our own edit names its token outright, in any theme.
      const inline = el.style
        .getPropertyValue(prop)
        .match(/var\((--[^)]+)\)/)?.[1]
      const byVar = inline && COLORS.find((c) => c.cssVar === inline)
      if (byVar) return { id: byVar.id, custom: value }
      if (TRANSPARENT.has(value))
        return { id: opts.allowNone ? "none" : "", custom: value }
      return {
        id: COLORS.find((c) => resolveColor(c.cssVar) === value)?.id ?? "",
        custom: value,
      }
    },
    css: (id) => {
      const own = customValue(id)
      if (own !== null) return { [prop]: own }
      const token = COLORS.find((c) => c.id === id)
      return { [prop]: token ? `var(${token.cssVar})` : "transparent" }
    },
  }
}

function stepControl(
  control: string,
  section: string,
  label: string,
  steps: { id: string; label: string; value: string }[],
  computed: (cs: CSSStyleDeclaration) => string,
  props: string[],
  show?: Control["show"]
): Control {
  return {
    control,
    section,
    label,
    show,
    custom: "length",
    groups: [
      { label, items: steps.map((s) => ({ id: s.id, label: s.label })) },
    ],
    read: (_, cs) => {
      const value = computed(cs)
      return {
        id: steps.find((s) => stepPx(s.value) === stepPx(value))?.id ?? "",
        custom: value,
      }
    },
    css: (id) => {
      const own = customValue(id)
      const value =
        own !== null ? `${own}px` : steps.find((s) => s.id === id)!.value
      return Object.fromEntries(props.map((p) => [p, value]))
    },
  }
}

function keywordControl(
  control: string,
  label: string,
  prop: string,
  options: string[],
  computed: (cs: CSSStyleDeclaration) => string
): Control {
  return {
    control,
    section: "Layout",
    label,
    show: (cs) => cs.display.includes("flex"),
    groups: [{ label, items: options.map((o) => ({ id: o, label: o })) }],
    read: (_, cs) => {
      const value = computed(cs)
      return { id: options.includes(value) ? value : "", custom: value }
    },
    css: (id) => ({ [prop]: id }),
  }
}

const isFlexOrGrid = (cs: CSSStyleDeclaration) => /(flex|grid)/.test(cs.display)

/** A weight shows nothing on an element with no border style: make it solid. */
const solidStroke = (c: Control): Control => ({
  ...c,
  css: (id) => ({ ...c.css(id), "border-style": "solid" }),
})

// Stroke weights, as px.
const STROKES = [0, 1, 2, 4].map((n) => ({
  id: String(n),
  label: `${n}px`,
  value: `${n}px`,
}))

// Elevation, by the theme's own variables and never by value.
const DEFAULT_SHADOWS = [
  { id: "xs", label: "xs", var: "--shadow-xs" },
  { id: "sm", label: "sm", var: "--shadow-sm" },
  { id: "md", label: "md", var: "--shadow-md" },
  { id: "lg", label: "lg", var: "--shadow-lg" },
  { id: "xl", label: "xl", var: "--shadow-xl" },
]
const SHADOWS = [
  { id: "none", label: "None", var: "" },
  // The app's own first; one it redefines takes the default's place.
  ...APP_SHADOWS.map((s) => ({ id: s.name, label: s.name, var: s.cssVar })),
  ...DEFAULT_SHADOWS.filter((d) => !APP_SHADOWS.some((s) => s.name === d.id)),
]

/** The distinct line heights the type tokens use, each named for the first token with it. */
const LINE_HEIGHTS: Option[] = []
/** The distinct letter spacings the type tokens use ("0" is normal). */
const TRACKINGS: Option[] = []
for (const t of TYPE) {
  if (t.lineHeight && !LINE_HEIGHTS.some((o) => o.id === t.lineHeight))
    LINE_HEIGHTS.push({ id: t.lineHeight, label: `${t.lineHeight} · ${t.id}` })
  const tracking = t.tracking === "normal" ? "0" : t.tracking
  if (tracking && !TRACKINGS.some((o) => o.id === tracking))
    TRACKINGS.push({ id: tracking, label: `${tracking} · ${t.id}` })
}
// Always there, whatever the app's own type tokens name.
if (!LINE_HEIGHTS.some((o) => o.id === "1.5"))
  LINE_HEIGHTS.push({ id: "1.5", label: "1.5" })
if (!TRACKINGS.some((o) => o.id === "0"))
  TRACKINGS.unshift({ id: "0", label: "0 · normal" })

const OPACITY_STEPS = ["1", "0.9", "0.75", "0.5", "0.25", "0.1", "0"]

/** A control for one side or corner (the property is longhand, e.g. border-top-width). */
function side(
  control: string,
  section: string,
  label: string,
  name: string,
  steps: { id: string; label: string; value: string }[],
  computed: keyof CSSStyleDeclaration,
  prop: string,
  of: string,
  solid = false
): Control[] {
  const base = stepControl(
    control,
    section,
    label,
    steps,
    (cs) => String(cs[computed]),
    [prop]
  )
  return [{ ...(solid ? solidStroke(base) : base), name, of }]
}

/** The groups whose parts can be set one by one: the panel's "Each side" toggles. */
export const SPLIT_GROUPS = [
  {
    id: "padding",
    toggle: "Each side",
    combined: ["padding-x", "padding-y"],
    sides: ["padding-top", "padding-right", "padding-bottom", "padding-left"],
  },
  {
    id: "radius",
    toggle: "Each corner",
    combined: ["radius"],
    sides: ["radius-tl", "radius-tr", "radius-br", "radius-bl"],
  },
  {
    id: "stroke",
    toggle: "Each side",
    combined: ["stroke-weight"],
    sides: ["stroke-top", "stroke-right", "stroke-bottom", "stroke-left"],
  },
] as const

// Each names its section; SECTIONS puts those in the order of Figma's panel.
export const CONTROLS: Control[] = [
  keywordControl(
    "direction",
    "Direction",
    "flex-direction",
    ["row", "column"],
    (cs) => cs.flexDirection
  ),
  keywordControl(
    "align",
    "Align",
    "align-items",
    ["normal", "flex-start", "center", "flex-end", "stretch", "baseline"],
    (cs) => cs.alignItems
  ),
  keywordControl(
    "justify",
    "Justify",
    "justify-content",
    ["normal", "flex-start", "center", "flex-end", "space-between"],
    (cs) => cs.justifyContent
  ),
  stepControl(
    "gap",
    "Layout",
    "Gap",
    SPACING,
    (cs) => (cs.rowGap === "normal" ? "0px" : cs.rowGap),
    ["gap"],
    isFlexOrGrid
  ),
  {
    ...stepControl(
      "padding-x",
      "Layout",
      "Padding X",
      SPACING,
      (cs) => cs.paddingLeft,
      ["padding-left", "padding-right"]
    ),
    sides: ["padding-left", "padding-right"],
  },
  {
    ...stepControl(
      "padding-y",
      "Layout",
      "Padding Y",
      SPACING,
      (cs) => cs.paddingTop,
      ["padding-top", "padding-bottom"]
    ),
    sides: ["padding-top", "padding-bottom"],
  },
  ...side(
    "padding-top",
    "Layout",
    "Top",
    "Padding top",
    SPACING,
    "paddingTop",
    "padding-top",
    "padding-y"
  ),
  ...side(
    "padding-right",
    "Layout",
    "Right",
    "Padding right",
    SPACING,
    "paddingRight",
    "padding-right",
    "padding-x"
  ),
  ...side(
    "padding-bottom",
    "Layout",
    "Bottom",
    "Padding bottom",
    SPACING,
    "paddingBottom",
    "padding-bottom",
    "padding-y"
  ),
  ...side(
    "padding-left",
    "Layout",
    "Left",
    "Padding left",
    SPACING,
    "paddingLeft",
    "padding-left",
    "padding-x"
  ),
  {
    ...stepControl(
      "radius",
      "Appearance",
      "Radius",
      RADII,
      (cs) => cs.borderTopLeftRadius,
      ["border-radius"]
    ),
    sides: ["radius-tl", "radius-tr", "radius-br", "radius-bl"],
  },
  ...side(
    "radius-tl",
    "Appearance",
    "Top left",
    "Radius top left",
    RADII,
    "borderTopLeftRadius",
    "border-top-left-radius",
    "radius"
  ),
  ...side(
    "radius-tr",
    "Appearance",
    "Top right",
    "Radius top right",
    RADII,
    "borderTopRightRadius",
    "border-top-right-radius",
    "radius"
  ),
  ...side(
    "radius-br",
    "Appearance",
    "Bottom right",
    "Radius bottom right",
    RADII,
    "borderBottomRightRadius",
    "border-bottom-right-radius",
    "radius"
  ),
  ...side(
    "radius-bl",
    "Appearance",
    "Bottom left",
    "Radius bottom left",
    RADII,
    "borderBottomLeftRadius",
    "border-bottom-left-radius",
    "radius"
  ),
  {
    control: "opacity",
    section: "Appearance",
    label: "Opacity",
    groups: [
      {
        label: "Opacity",
        items: OPACITY_STEPS.map((v) => ({
          id: v,
          label: `${Math.round(Number(v) * 100)}%`,
        })),
      },
    ],
    read: (_, cs) => {
      const v = Number(cs.opacity)
      return {
        id: OPACITY_STEPS.find((o) => Number(o) === v) ?? "",
        custom: `${Math.round(v * 100)}%`,
      }
    },
    css: (id) => ({ opacity: id }),
  },
  {
    control: "shadow",
    section: "Effects",
    label: "Shadow",
    // A line is 2px of colour; a shadow on it only smudges.
    show: (_, el) => el.getAttribute("data-kind") !== "vector",
    groups: [
      {
        label: "Elevation",
        items: SHADOWS.map((s) => ({ id: s.id, label: s.label })),
      },
    ],
    read: (el, cs) => {
      // Computed shadows come back reformatted: our own edit names its variable.
      const inline = el.style.getPropertyValue("box-shadow")
      const byVar = SHADOWS.find((s) => s.var && inline.includes(`(${s.var})`))
      if (byVar) return { id: byVar.id, custom: cs.boxShadow }
      if (cs.boxShadow === "none") return { id: "none", custom: "none" }
      return { id: "", custom: "custom" }
    },
    css: (id) => {
      const s = SHADOWS.find((x) => x.id === id)
      return { "box-shadow": s?.var ? `var(${s.var})` : "none" }
    },
  },
  colorControl("fill", "Fill", "background-color", (cs) => cs.backgroundColor, {
    allowNone: true,
  }),
  colorControl(
    "border-colour",
    "Stroke",
    "border-color",
    (cs) => cs.borderTopColor,
    {
      show: (cs) => cs.borderTopWidth !== "0px",
    }
  ),
  {
    ...solidStroke(
      stepControl(
        "stroke-weight",
        "Stroke",
        "Weight",
        STROKES,
        (cs) => cs.borderTopWidth,
        ["border-width"]
      )
    ),
    sides: ["stroke-top", "stroke-right", "stroke-bottom", "stroke-left"],
  },
  ...side(
    "stroke-top",
    "Stroke",
    "Top",
    "Stroke top",
    STROKES,
    "borderTopWidth",
    "border-top-width",
    "stroke-weight",
    true
  ),
  ...side(
    "stroke-right",
    "Stroke",
    "Right",
    "Stroke right",
    STROKES,
    "borderRightWidth",
    "border-right-width",
    "stroke-weight",
    true
  ),
  ...side(
    "stroke-bottom",
    "Stroke",
    "Bottom",
    "Stroke bottom",
    STROKES,
    "borderBottomWidth",
    "border-bottom-width",
    "stroke-weight",
    true
  ),
  ...side(
    "stroke-left",
    "Stroke",
    "Left",
    "Stroke left",
    STROKES,
    "borderLeftWidth",
    "border-left-width",
    "stroke-weight",
    true
  ),
  {
    control: "text-style",
    section: "Text",
    label: "Style",
    custom: "type",
    // A style sets line height and spacing too: earlier edits of those go.
    overrides: ["line-height", "letter-spacing"],
    groups: [
      {
        label: "Type",
        items: TYPE.map((t) => ({ id: t.id, label: `${t.id} · ${t.size}` })),
      },
    ],
    read: (_, cs) => {
      const size = px(cs.fontSize)
      const lh = px(cs.lineHeight)
      const match = TYPE.find((t) => {
        const tSize = px(t.size)
        if (tSize !== size) return false
        if (t.weight !== null && String(t.weight) !== cs.fontWeight)
          return false
        if (t.lineHeight === null) return true
        const tLh = t.lineHeight.endsWith("px")
          ? px(t.lineHeight)
          : px(String(tSize * parseFloat(t.lineHeight)))
        return Math.abs(tLh - lh) < 0.6
      })
      return { id: match?.id ?? "", custom: `${size}px / ${cs.fontWeight}` }
    },
    css: (id): Record<string, string> => {
      const own = customValue(id)
      if (own !== null) {
        const [size, weight = ""] = own.split("/")
        return { "font-size": `${size}px`, "font-weight": weight }
      }
      const t = TYPE.find((t) => t.id === id)!
      return {
        "font-size": t.size,
        ...(t.weight !== null ? { "font-weight": String(t.weight) } : {}),
        ...(t.lineHeight !== null ? { "line-height": t.lineHeight } : {}),
        ...(t.tracking !== null ? { "letter-spacing": t.tracking } : {}),
      }
    },
  },
  {
    control: "line-height",
    section: "Text",
    label: "Line height",
    groups: [{ label: "Line height", items: LINE_HEIGHTS }],
    read: (_, cs) => {
      const size = px(cs.fontSize)
      const lh = cs.lineHeight === "normal" ? size * 1.2 : px(cs.lineHeight)
      const match = LINE_HEIGHTS.find((o) =>
        o.id.endsWith("px")
          ? Math.abs(px(o.id) - lh) < 0.6
          : Math.abs(Number(o.id) * size - lh) < 0.02 * size
      )
      return { id: match?.id ?? "", custom: `${lh}px` }
    },
    css: (id) => ({ "line-height": id }),
  },
  {
    control: "letter-spacing",
    section: "Text",
    label: "Letter spacing",
    groups: [{ label: "Letter spacing", items: TRACKINGS }],
    read: (_, cs) => {
      const size = px(cs.fontSize)
      const ls = cs.letterSpacing === "normal" ? 0 : px(cs.letterSpacing)
      const match = TRACKINGS.find(
        (o) =>
          Math.abs(parseFloat(o.id) * (o.id === "0" ? 0 : size) - ls) < 0.02
      )
      return { id: match?.id ?? "", custom: `${ls}px` }
    },
    css: (id) => ({ "letter-spacing": id === "0" ? "normal" : id }),
  },
  {
    control: "text-align",
    section: "Text",
    label: "Align",
    groups: [
      {
        label: "Align",
        items: ["left", "center", "right"].map((o) => ({
          id: o,
          label: o === "center" ? "centre" : o,
        })),
      },
    ],
    read: (_, cs) => {
      const v =
        cs.textAlign === "start"
          ? "left"
          : cs.textAlign === "end"
            ? "right"
            : cs.textAlign
      return {
        id: ["left", "center", "right"].includes(v) ? v : "",
        custom: v,
      }
    },
    css: (id) => ({ "text-align": id }),
  },
  colorControl("text-colour", "Text", "color", (cs) => cs.color),
]

export const optionLabel = (c: Control, id: string) => {
  const own = customValue(id)
  if (own !== null) return customLabel(c.custom, own)
  return c.groups.flatMap((g) => g.items).find((o) => o.id === id)?.label ?? id
}

/** The from/to text a change record shows: the option label, or "custom · …". */
export function describe(c: Control, r: Reading) {
  return r.id ? optionLabel(c, r.id) : `custom · ${r.custom}`
}

// Figma's order; the panel shows Text only for elements that have some.
export const SECTIONS = [
  "Layout",
  "Appearance",
  "Text",
  "Fill",
  "Stroke",
  "Effects",
]

/** "Text style", "Fill", "Border colour", "Padding X"… */
export function changeName(c: Control) {
  if (c.name) return c.name
  if (c.label === "Style") return "Text style"
  if (c.control === "stroke-weight") return "Stroke weight"
  if (c.control === "text-align") return "Text align"
  if (c.label !== "Colour") return c.label
  return c.section === "Fill" ? "Fill" : `${c.section} colour`
}

// Design-token options for the canvas editor: the app's own Tailwind theme
// (app-theme.ts) and tokens.json. The editor only offers these, so every edit
// maps back to a token rather than a raw value.
//
// tokens.json as the canvas ships it is a stand-in: for each kind of token
// the app's theme has enough of, the app's replace it. Once a team writes its
// own tokens.json, its entries stay and the theme's are added.

import { APP_THEME, type AppTheme } from "../app-theme"
import tokens from "../tokens.json"

export type ColorToken = {
  id: string
  group: string
  label: string
  cssVar: string
}
export type TypeToken = {
  id: string
  className: string
  size: string
  /** Null when the token leaves it as it is. */
  weight: number | null
  lineHeight: string | null
  tracking: string | null
}
export type StepToken = { id: string; label: string; value: string }

type RawColor = { var?: string }
const COLOR_GROUPS: [key: keyof typeof tokens.color, label: string][] = [
  ["ink", "Ink"],
  ["brand", "Brand"],
  ["status", "Status"],
  ["brandScale", "Brand scale"],
]

const OWN_FILE = tokens.$meta.name !== "Design Canvas — default design tokens"
/** Whether tokens.json's entries are offered beside `count` of the app's. */
const keepsFile = (count: number, enough: number) => OWN_FILE || count < enough

/** The app's first, then the file's it doesn't already have. */
export function merge<T>(
  app: T[],
  file: T[],
  key: (t: T) => string,
  keep: boolean
) {
  const has = new Set(app.map(key))
  return keep ? [...app, ...file.filter((t) => !has.has(key(t)))] : app
}

/** "brand-500" and its siblings are a scale of their own. */
export const appColors = (theme: AppTheme): ColorToken[] =>
  theme.colors.map(({ name, cssVar }) => {
    const scale = /^(.+)-\d+$/.exec(name)?.[1]
    return {
      id: `app.${name}`,
      group: scale ? `${scale[0]!.toUpperCase()}${scale.slice(1)}` : "Theme",
      label: name,
      cssVar,
    }
  })

const APP: AppTheme = APP_THEME ?? {
  colors: [],
  radii: [],
  shadows: [],
  text: [],
  spacing: null,
  steps: [],
  fallbacks: {},
}

const FILE_COLORS: ColorToken[] = COLOR_GROUPS.flatMap(([key, group]) =>
  Object.entries(tokens.color[key] as Record<string, RawColor>)
    .filter(([, t]) => t.var)
    .map(([name, t]) => ({
      id: `${key}.${name}`,
      group,
      label: key === "brandScale" ? `brand-${name}` : name,
      cssVar: t.var!,
    }))
)

// Line heights in the scale are unitless multipliers; control ones are px.
const lh = (v: number | string) => (typeof v === "number" ? String(v) : v)

export const COLORS = merge(
  appColors(APP),
  FILE_COLORS,
  (c) => c.cssVar,
  keepsFile(APP.colors.length, 6)
)

const FILE_TYPE: TypeToken[] = [
  ...tokens.typography.scale,
  ...tokens.typography.control,
].map((t) => ({
  id: t.role,
  className: t.class.slice(1),
  size: t.size,
  weight: t.weight,
  lineHeight: lh(t.lineHeight),
  tracking: "tracking" in t && t.tracking !== "0" ? t.tracking : "normal",
}))

export const TYPE = merge(
  APP.text.map(
    ({ name, ...t }): TypeToken => ({
      id: name,
      className: `text-${name}`,
      ...t,
    })
  ),
  FILE_TYPE,
  (t) => t.id,
  keepsFile(APP.text.length, 3)
)

const step = ({ name, value }: { name: string; value: string }) => ({
  id: name,
  label: `${name} · ${value}`,
  value,
})

// Spacing is a 4px step unless the app's theme says otherwise; labels are the
// Tailwind numbers (p-4 = 16px). Smallest first.
const BASE = APP.spacing ?? 4
export const SPACING: StepToken[] = [
  ...[0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 16].map((n) =>
    step({ name: String(n), value: `${n * BASE}px` })
  ),
  ...APP.steps.map(step),
].sort((a, b) => parseFloat(a.value) - parseFloat(b.value))

/** The app's own elevations, for the Shadow control. */
export const APP_SHADOWS = APP.shadows

const FILE_RADII: StepToken[] = [
  ...Object.entries(tokens.radius).map(([name, t]) => ({
    id: name,
    label: `${name} · ${t.value}`,
    value: t.value,
  })),
]

// The app's radii, with the two ends Tailwind always has.
const APP_RADII = APP.radii.length
  ? merge(
      APP.radii.map(step),
      [step({ name: "full", value: "9999px" })],
      (r) => r.id,
      true
    )
  : []
export const RADII: StepToken[] = [
  { id: "none", label: "none · 0", value: "0px" },
  ...merge(
    APP_RADII,
    FILE_RADII,
    (r) => r.id,
    keepsFile(APP_RADII.length, 1)
  ).filter((r) => r.id !== "none"),
]

/**
 * Theme variables Tailwind leaves out of the page while no class uses them,
 * given their values so a pick shows. In Tailwind's own layer and at no
 * specificity: wherever the app does set one, the app's wins.
 */
export const THEME_CSS = Object.keys(APP.fallbacks).length
  ? `@layer theme { :where(:root) { ${Object.entries(APP.fallbacks)
      .map(([k, v]) => `${k}: ${v};`)
      .join(" ")} } }`
  : ""

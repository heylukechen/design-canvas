// Design-token options for the canvas editor, read from the design system's
// source of truth. The editor only offers these, so every edit maps back to a
// token rather than a raw value.

import tokens from "@/public/design-tokens/tokens.json"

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
  weight: number
  lineHeight: string
  tracking: string
}
export type StepToken = { id: string; label: string; value: string }

type RawColor = { var?: string }
const COLOR_GROUPS: [key: keyof typeof tokens.color, label: string][] = [
  ["ink", "Ink"],
  ["brand", "Brand"],
  ["status", "Status"],
  ["brandScale", "Brand scale"],
]

export const COLORS: ColorToken[] = COLOR_GROUPS.flatMap(([key, group]) =>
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

export const TYPE: TypeToken[] = [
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

// Spacing is a 4px step; labels are the Tailwind numbers (p-4 = 16px).
export const SPACING: StepToken[] = [
  0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 16,
].map((n) => ({
  id: String(n),
  label: `${n} · ${n * 4}px`,
  value: `${n * 4}px`,
}))

export const RADII: StepToken[] = [
  { id: "none", label: "none · 0", value: "0px" },
  ...Object.entries(tokens.radius).map(([name, t]) => ({
    id: name,
    label: `${name} · ${t.value}`,
    value: t.value,
  })),
]

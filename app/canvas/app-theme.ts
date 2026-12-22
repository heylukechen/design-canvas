// The app's own Tailwind theme. Null as written: at build time
// tooling/read-theme.cjs replaces this whole module with what the app's
// stylesheet declares in @theme. editor/tokens.ts offers it in the panel.

type Named = { name: string }

export type AppTheme = {
  /** Named as in the app's classes: "primary" is bg-primary, text-primary. */
  colors: (Named & { cssVar: string })[]
  radii: (Named & { value: string })[]
  shadows: (Named & { cssVar: string })[]
  text: (Named & {
    size: string
    weight: number | null
    lineHeight: string | null
    tracking: string | null
  })[]
  /** One spacing step in px, when the app changes Tailwind's 4. */
  spacing: number | null
  steps: (Named & { value: string })[]
  /** Values for theme variables Tailwind leaves out while nothing uses them. */
  fallbacks: Record<string, string>
}

export const APP_THEME = null as AppTheme | null

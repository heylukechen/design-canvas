// The app's own components/ui components. Empty as written: in an app the
// canvas was added to, tooling/read-components.cjs replaces this whole module
// at build time. library.tsx makes Assets entries of them.

import type * as React from "react"

export type AppProp =
  | { name: string; type: "enum"; options: string[]; default: string }
  | { name: string; type: "text"; required: boolean }
  | { name: string; type: "boolean"; default: boolean }

export type AppComponent = {
  name: string
  component: React.ElementType
  importFrom: string
  /** How it's exported: its name, or "default". */
  export: string
  props: AppProp[]
  /** Takes children, so it gets a Label. */
  children: boolean
  /** A form control: takes `disabled` though its own types don't say so. */
  disabled: boolean
  /** Has no required prop the panel couldn't fill in. */
  drawable: boolean
  /** The only component its file exports: not one part of a set. */
  alone: boolean
}

export const APP_COMPONENTS: AppComponent[] = []

import { describe, expect, it } from "vitest"

import type { AppComponent } from "../app-components"
import { LIBRARY, withApp, withDefaults } from "../library"
import { readComponents, withAppFiles } from "./read-components.cjs"

const BUTTON = `
import { cva, type VariantProps } from "class-variance-authority"
const buttonVariants = cva("x", {
  variants: {
    tone: { solid: "a", "extra-soft": "b" },
    wide: { true: "w" },
  },
  defaultVariants: { tone: "solid" },
})
export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> { loading?: boolean; icon?: Icon }
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ tone = "extra-soft", ...props }, ref) => <button ref={ref} {...props} />
)
`

describe("readComponents", () => {
  it("reads cva variants, own props and defaults through forwardRef", () => {
    expect(readComponents("button.tsx", BUTTON)).toEqual([
      {
        name: "Button",
        export: "Button",
        children: true,
        disabled: true,
        drawable: true,
        props: [
          { name: "loading", type: "boolean", default: false },
          {
            name: "tone",
            type: "enum",
            options: ["solid", "extra-soft"],
            default: "extra-soft",
          },
          { name: "wide", type: "boolean", default: false },
        ],
      },
    ])
  })

  it("won't draw one with a required prop the panel can't write", () => {
    const [list] = readComponents(
      "list.tsx",
      "export default function List({ items }: { items: Row[]; title: string }) { return null }"
    )
    expect(list).toMatchObject({
      name: "List",
      export: "default",
      drawable: false,
    })
  })

  it("passes over helpers, hooks and constants", () => {
    const source = `export const SIZES = ["a"]
export const useThing = () => null
export const Icons = { a: 1 }
export function Tag(props: { children: React.ReactNode }) { return null }`
    expect(readComponents("tag.tsx", source).map((c) => c.name)).toEqual([
      "Tag",
    ])
  })
})

describe("withAppFiles", () => {
  const source = `import { Button } from "./ui/button"
import {
  Tabs,
  TabsList,
} from "./ui/tabs"
import { cn } from "./ui/utils"`
  const run = (files: Record<string, string>) =>
    withAppFiles(
      source,
      (n) => files[n] ?? null,
      (n) => `../../components/ui/${n}`
    )

  it("uses the app's file when it exports all that's needed", () => {
    const out = run({
      button: "export { Button, buttonVariants }",
      tabs: "export function Tabs() {}",
    })
    expect(out).toContain('import { Button } from "../../components/ui/button"')
    expect(out).toContain('from "./ui/tabs"')
    expect(out).toContain('from "./ui/utils"')
  })

  it("keeps the canvas's copy over a component built on other primitives", () => {
    const button =
      'import { Button as B } from "@base-ui/react"\nexport { Button }'
    expect(run({ button })).toContain('import { Button } from "./ui/button"')
  })
})

describe("the library with the app's components", () => {
  const stock = LIBRARY.find((e) => e.id === "button")!
  const own: AppComponent = {
    name: "Button",
    component: stock.instance!.of,
    importFrom: "@/components/ui/button",
    export: "Button",
    props: [
      {
        name: "tone",
        type: "enum",
        options: ["solid", "soft"],
        default: "solid",
      },
    ],
    children: true,
    disabled: true,
    drawable: true,
    alone: true,
  }
  const Pill = () => null
  const pill: AppComponent = {
    ...own,
    name: "StatusPill",
    component: Pill,
    importFrom: "@/components/ui/status-pill",
    props: [{ name: "title", type: "text", required: true }],
    children: false,
    disabled: false,
  }

  it("gives a stock entry the app's own props, under the same id", () => {
    const [button] = withApp([stock], [own])
    expect(button!.id).toBe("button")
    expect(button!.props.map((p) => p.name)).toEqual([
      "label",
      "tone",
      "disabled",
    ])
    expect(button!.jsx(withDefaults(button!, { tone: "soft" }))).toBe(
      '<Button tone="soft">Button</Button>'
    )
  })

  it("adds the app's other components, writing the props they need", () => {
    const list = withApp(
      [stock],
      [own, pill, { ...pill, name: "Part", alone: false }]
    )
    expect(list.map((e) => e.name)).toEqual(["StatusPill", "Button"])
    expect(list[0]).toMatchObject({ id: "app-status-pill", group: "Your app" })
    expect(list[0]!.jsx(withDefaults(list[0]!, {}))).toBe(
      '<StatusPill title="Status pill" />'
    )
  })
})

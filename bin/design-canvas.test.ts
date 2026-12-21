import { describe, expect, it } from "vitest"

import {
  addCssImport,
  addHydrationFlag,
  relativeImport,
  removeCssImport,
  removeHydrationFlag,
  rewriteImports,
  skillText,
  targetOf,
  unwrapNextConfig,
  wrapNextConfig,
} from "./design-canvas.mjs"

const HELPER = "./app/canvas/tooling/with-design-canvas.cjs"

describe("placing files", () => {
  it("keeps the canvas in one folder, shared files in canvas/ui", () => {
    expect(targetOf("app/canvas/page.tsx", "src/app")).toBe(
      "src/app/canvas/page.tsx"
    )
    expect(targetOf("components/ui/button.tsx", "app")).toBe(
      "app/canvas/ui/button.tsx"
    )
    expect(targetOf("lib/utils", "app")).toBe("app/canvas/ui/utils")
    expect(targetOf("hooks/use-x", "app")).toBeNull()
    expect(relativeImport("app/canvas/ui/x.tsx", "app/canvas/ui/utils")).toBe(
      "./utils"
    )
  })

  it("turns @/ imports into relative ones and lists what they pull in", () => {
    const source = [
      'import { Button } from "@/components/ui/button"',
      'import { cn } from "@/lib/utils"',
      'import { refuse } from "@/app/api/canvas-local-only"',
      'const lazy = import("@/components/ui/dialog")',
      'import { ok } from "./local"',
    ].join("\n")
    const { text, needs } = rewriteImports(
      source,
      "src/app/canvas/editor/panel.tsx",
      "src/app"
    )
    expect(text).toBe(
      [
        'import { Button } from "../ui/button"',
        'import { cn } from "../ui/utils"',
        'import { refuse } from "../../api/canvas-local-only"',
        'const lazy = import("../ui/dialog")',
        'import { ok } from "./local"',
      ].join("\n")
    )
    expect(needs.sort()).toEqual([
      "components/ui/button.tsx",
      "components/ui/dialog.tsx",
      "lib/utils.ts",
    ])
  })

  it("refuses an import it can't place", () => {
    expect(() =>
      rewriteImports('import x from "@/hooks/x"', "app/canvas/a.tsx", "app")
    ).toThrow(/hooks\/x/)
  })
})

describe("the Claude Code skill", () => {
  it("points at the canvas where the app keeps it", () => {
    const text =
      "node app/canvas/tooling/check-changes.mjs; app/canvas/tokens.json"
    expect(skillText(text, "app")).toBe(text)
    expect(skillText(text, "src/app")).toBe(
      "node src/app/canvas/tooling/check-changes.mjs; src/app/canvas/tokens.json"
    )
  })
})

describe("the stylesheet", () => {
  const css =
    '@import "tailwindcss" source("../");\n@import "tw-animate-css";\n'

  it("imports the theme layer right after Tailwind, once", () => {
    const after = addCssImport(css, "./canvas/canvas.css")!
    expect(after).toBe(
      '@import "tailwindcss" source("../");\n@import "./canvas/canvas.css";\n@import "tw-animate-css";\n'
    )
    expect(addCssImport(after, "./canvas/canvas.css")).toBe(after)
    expect(removeCssImport(after)).toBe(css)
  })

  it("gives up without a Tailwind import", () => {
    expect(addCssImport("body { margin: 0 }", "./x.css")).toBeNull()
  })
})

describe("the root layout", () => {
  it("lets the theme switch set <html>'s class, once", () => {
    const layout = '<html lang="en">\n  <body>{children}</body>\n</html>'
    const flagged = addHydrationFlag(layout)
    expect(flagged).toBe(
      '<html suppressHydrationWarning lang="en">\n  <body>{children}</body>\n</html>'
    )
    expect(addHydrationFlag(flagged)).toBe(flagged)
    expect(removeHydrationFlag(flagged)).toBe(layout)
    expect(addHydrationFlag("<html>")).toBe("<html suppressHydrationWarning>")
  })
})

describe("the Next config", () => {
  const roundTrip = (before: string) => {
    const wrapped = wrapNextConfig(before, HELPER)!
    expect(wrapped).toContain("withDesignCanvas(")
    expect(wrapNextConfig(wrapped, HELPER)).toBe(wrapped)
    return { wrapped, unwrapped: unwrapNextConfig(wrapped) }
  }

  it("wraps create-next-app's config and takes it out again", () => {
    const before = [
      'import type { NextConfig } from "next";',
      "",
      "const nextConfig: NextConfig = {",
      "  /* config options here */",
      "};",
      "",
      "export default nextConfig;",
      "",
    ].join("\n")
    const { wrapped, unwrapped } = roundTrip(before)
    expect(wrapped).toBe(
      [
        'import type { NextConfig } from "next";',
        `import { withDesignCanvas } from "${HELPER}";`,
        "",
        "const nextConfig: NextConfig = {",
        "  /* config options here */",
        "};",
        "",
        "export default withDesignCanvas(nextConfig);",
        "",
      ].join("\n")
    )
    expect(unwrapped).toBe(before)
  })

  it("wraps an inline object, a function and module.exports", () => {
    const doc =
      "// @ts-check\n\n/** @type {import('next').NextConfig} */\nexport default {\n  reactStrictMode: true,\n}\n"
    const object = roundTrip(doc)
    expect(object.wrapped).toMatch(
      /^\/\/ @ts-check\n\nimport \{ withDesignCanvas \}[^\n]*\n\n\/\*\* @type[^\n]*\*\/\nexport default withDesignCanvas\(\{/
    )
    expect(object.unwrapped).toBe(doc)
    const fnText =
      'import x from "x"\n\nexport default function config(phase) {\n  return { distDir: phase }\n}\n'
    const fn = roundTrip(fnText)
    expect(fn.wrapped).toContain("withDesignCanvas(function config(phase) {")
    expect(fn.unwrapped).toBe(fnText)
    const plain = "module.exports = {\n  output: 'standalone',\n}\n"
    const cjs = roundTrip(plain)
    expect(cjs.wrapped).toMatch(/^const \{ withDesignCanvas \} = require\(/)
    expect(cjs.unwrapped).toBe(plain)
  })

  it("leaves shapes it can't edit safely to the person", () => {
    expect(wrapNextConfig("const a = {}\n", HELPER)).toBeNull()
    expect(
      wrapNextConfig("export default config\n\nfunction config() {}\n", HELPER)
    ).toBeNull()
    expect(
      unwrapNextConfig(
        `import { withDesignCanvas } from "${HELPER}"\nexport default withDesignCanvas(c, { include: /ui/ })\n`
      )
    ).toBeNull()
  })
})

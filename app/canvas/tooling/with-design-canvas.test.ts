import { afterEach, describe, expect, it, vi } from "vitest"

import { withDesignCanvas } from "./with-design-canvas.cjs"

const DEV = "phase-development-server"
const BUILD = "phase-production-build"
const ctx = { defaultConfig: {} }

type Rule = { condition?: unknown; loaders: unknown[] }
const tsxRules = (c: { turbopack?: { rules?: Record<string, unknown> } }) =>
  c.turbopack?.rules?.["*.tsx"] as Rule[] | undefined

describe("withDesignCanvas", () => {
  afterEach(() => vi.unstubAllEnvs())

  it("tags and turns the editor on in dev only", async () => {
    vi.stubEnv("NEXT_PUBLIC_CANVAS_EDITOR", "")
    const config = withDesignCanvas({ reactStrictMode: true })
    const dev = await config(DEV, ctx)
    expect(dev.env?.NEXT_PUBLIC_CANVAS_EDITOR).toBe("1")
    expect(dev.reactStrictMode).toBe(true)
    expect(tsxRules(dev)).toHaveLength(3)

    const build = await config(BUILD, ctx)
    expect(build.env?.NEXT_PUBLIC_CANVAS_EDITOR).toBe("0")
    expect(tsxRules(build)).toHaveLength(1)
    // Cards are found either way: the built board shows them too.
    expect(build.turbopack?.rules?.["*.ts"]).toHaveLength(3)
  })

  it("follows NEXT_PUBLIC_CANVAS_EDITOR either way", async () => {
    vi.stubEnv("NEXT_PUBLIC_CANVAS_EDITOR", "1")
    expect(tsxRules(await withDesignCanvas()(BUILD, ctx))).toHaveLength(3)
    vi.stubEnv("NEXT_PUBLIC_CANVAS_EDITOR", "0")
    expect(tsxRules(await withDesignCanvas()(DEV, ctx))).toHaveLength(1)
  })

  it("keeps the app's own env, rules and loaders", async () => {
    vi.stubEnv("NEXT_PUBLIC_CANVAS_EDITOR", "")
    const config = withDesignCanvas({
      env: { API: "x" },
      turbopack: {
        rules: { "*.svg": ["@svgr/webpack"], "*.tsx": ["my-loader"] },
      },
    })
    const dev = await config(DEV, ctx)
    expect(dev.env).toEqual({ API: "x", NEXT_PUBLIC_CANVAS_EDITOR: "1" })
    expect(dev.turbopack?.rules?.["*.svg"]).toEqual(["@svgr/webpack"])
    const rules = tsxRules(dev)!
    expect(rules).toHaveLength(4)
    expect(rules[0]).toEqual({ loaders: ["my-loader"] })
  })

  it("wraps a config function, sync or async", async () => {
    vi.stubEnv("NEXT_PUBLIC_CANVAS_EDITOR", "")
    const sync = withDesignCanvas((phase) => ({ distDir: phase }))
    expect((await sync(DEV, ctx)).distDir).toBe(DEV)
    const later = withDesignCanvas(async () => ({ basePath: "/docs" }))
    const dev = await later(DEV, ctx)
    expect(dev.basePath).toBe("/docs")
    expect(tsxRules(dev)).toHaveLength(3)
  })

  it("tags only the paths asked for", async () => {
    vi.stubEnv("NEXT_PUBLIC_CANVAS_EDITOR", "")
    const include = /(^|\/)src\/ui\//
    const dev = await withDesignCanvas({}, { include })(DEV, ctx)
    const all = (tsxRules(dev)![2]!.condition as { all: unknown[] }).all
    expect(all).toContainEqual({ path: include })
  })
})

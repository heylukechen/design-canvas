import { createRequire } from "node:module"
import path from "node:path"

import ts from "typescript"
import { describe, expect, it } from "vitest"

const require = createRequire(import.meta.url)
const loader = require("./source-tag-loader.cjs") as (
  this: { resourcePath: string },
  source: string
) => string

const tag = (source: string) =>
  loader.call(
    { resourcePath: path.join(process.cwd(), "components/sample.tsx") },
    source
  )

/** The tagged source must still parse as TSX. */
const parses = (source: string) => {
  const sf = ts.createSourceFile(
    "x.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  )
  return (sf as unknown as { parseDiagnostics: unknown[] }).parseDiagnostics
    .length
}

describe("source tag loader", () => {
  it("tags plain elements with their file, line and name", () => {
    const out = tag("export const A = () => <div>hi</div>\n")
    expect(out).toContain('<div data-src="components/sample.tsx:1:')
    expect(out).toContain('data-layer="div"')
    expect(parses(out)).toBe(0)
  })

  it("tags a generic component after its type arguments", () => {
    const src = `export const A = () => (
  <BtnGroup<Show>
    label="Show"
  />
)\n`
    const out = tag(src)
    expect(out).toMatch(/<BtnGroup<Show> data-src=/)
    expect(parses(out)).toBe(0)
  })

  it("handles nested and multiple type arguments, and self-closing", () => {
    const src = `export const A = () => (
  <>
    <Pick<Map<string, number>, "a"> value={1} />
    <List<Array<string>>>x</List>
  </>
)\n`
    const out = tag(src)
    expect(out).toMatch(/<Pick<Map<string, number>, "a"> data-src=/)
    expect(out).toMatch(/<List<Array<string>> data-src=/)
    expect(parses(out)).toBe(0)
  })

  it("leaves fragments alone", () => {
    const out = tag("export const A = () => <><span /></>\n")
    expect(out).not.toContain('data-src="components/sample.tsx:1:22')
    expect(parses(out)).toBe(0)
  })
})

// Turbopack loader: tags every JSX element in canvas previews with
// data-src="<project path>:<line>:<column>" so the canvas can map a clicked
// element back to the line that renders it, and data-layer="<tag>" so the
// Layers panel can name it.
//
// It only inserts text right after each tag name — no reprinting — so every
// other line, column and the source map stay as written. Inserted first, the
// tag loses to a later {...props} spread, so a component like <Button> ends up
// with the call site's location rather than its own.
//
// Wired up by with-design-canvas.cjs: canvas previews, and the components
// they are made of, in `next dev` (and in a build with
// NEXT_PUBLIC_CANVAS_EDITOR=1).

// Turbopack runs loaders as CommonJS, so this file uses require().
/* eslint-disable @typescript-eslint/no-require-imports */
const path = require("node:path")
const ts = require("typescript")

// Elements that reject unknown props.
const SKIP = new Set([
  "Fragment",
  "React.Fragment",
  "Suspense",
  "React.Suspense",
])

/**
 * @this {{ resourcePath: string }}
 * @param {string} source
 */
module.exports = function sourceTagLoader(source) {
  const file = this.resourcePath
  const rel = path.relative(process.cwd(), file).split(path.sep).join("/")
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  )

  /** @type {[number, string][]} */
  const inserts = []
  /** @param {import("typescript").Node} node */
  const visit = (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const name = node.tagName.getText(sf)
      const tagged = node.attributes.properties.some(
        (a) => ts.isJsxAttribute(a) && a.name.getText(sf) === "data-src"
      )
      if (!SKIP.has(name) && !name.endsWith(".Provider") && !tagged) {
        const { line, character } = sf.getLineAndCharacterOfPosition(
          node.tagName.getStart(sf)
        )
        // Right after the tag name, or after its type arguments when it has
        // them: <Group<Show> label="x" /> must stay <Group<Show> data-src=… .
        let at = node.tagName.end
        if (node.typeArguments && node.typeArguments.length > 0) {
          const close = /^\s*,?\s*>/.exec(source.slice(node.typeArguments.end))
          at = node.typeArguments.end + (close ? close[0].length : 0)
        }
        inserts.push([
          at,
          // data-layer names the layer in the editor's Layers panel: the JSX
          // tag as written, so <Button> reads as an instance of Button.
          ` data-src="${rel}:${line + 1}:${character + 1}" data-layer="${name}"`,
        ])
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)

  let out = source
  for (const [at, text] of inserts.sort((a, b) => b[0] - a[0])) {
    out = out.slice(0, at) + text + out.slice(at)
  }
  return out
}

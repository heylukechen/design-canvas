// Turbopack loader for ../app-theme.ts: replaces it with what the app's own
// stylesheet declares in Tailwind's @theme (colours, radii, text sizes,
// shadows, spacing), so the editor's panel offers the app's tokens and can't
// drift from them. Wired up by with-design-canvas.cjs. The stylesheets it
// read are reported to Turbopack, so a change to one shows up at once.

// Turbopack runs loaders as CommonJS, so this file uses require().
/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("node:fs")
const { createRequire } = require("node:module")
const path = require("node:path")

const { projectFiles, projectFolders } = require("./find-cards.cjs")

/** @typedef {Record<string, string>} Vars */

/** @param {string} css */
const noComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "")

/**
 * The custom properties of every block whose opening matches, later ones
 * winning.
 * @param {string} css
 * @param {RegExp} opening a global pattern that ends at the block's "{"
 * @returns {Vars}
 */
function varsIn(css, opening) {
  /** @type {Vars} */
  const vars = {}
  for (const m of css.matchAll(opening)) {
    const start = m.index + m[0].length
    let depth = 1
    let end = start
    while (end < css.length && depth > 0) {
      if (css[end] === "{") depth++
      if (css[end] === "}") depth--
      end++
    }
    // Nested blocks (@keyframes) hold nothing to offer.
    const body = css.slice(start, end - 1).replace(/[^;{}]*\{[^{}]*\}/g, "")
    for (const d of body.matchAll(/(--[\w-]+\*?)\s*:\s*([^;]+)/g))
      if (d[1] && d[2]) vars[d[1]] = d[2].trim().replace(/\s+/g, " ")
  }
  return vars
}

/**
 * Put each var(--x) in a value in place, as far as they're known.
 * @param {string} value
 * @param {Vars} vars
 * @param {number} [depth]
 * @returns {string}
 */
function resolve(value, vars, depth = 0) {
  if (depth > 8) return value
  return value.replace(
    /var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/g,
    (all, name, fallback) => {
      const v = vars[name] ?? fallback
      // --font-sans: var(--font-sans) names itself: leave it.
      return v === undefined || v === all
        ? all
        : resolve(v.trim(), vars, depth + 1)
    }
  )
}

/**
 * A length in px, or a plain number, worked out from px, rem and calc().
 * Null for anything else (clamp, vw, em).
 * @param {string} value
 * @returns {{ n: number, unit: "px" | "" } | null}
 */
function measure(value) {
  const tokens = value
    .replace(/\bcalc\(/g, "(")
    .match(/\d*\.?\d+(?:px|rem)?(?![\w%.])|[-+*/()]|\S/g)
  if (!tokens) return null
  let at = 0
  let px = false
  let ok = true
  /** @returns {number} */
  const atom = () => {
    const t = tokens[at++]
    if (t === "-") return -atom()
    if (t === "(") {
      const v = sum()
      if (tokens[at++] !== ")") ok = false
      return v
    }
    if (!t || !/^\d*\.?\d+(px|rem)?$/.test(t)) {
      ok = false
      return 0
    }
    if (/px|rem/.test(t)) px = true
    return parseFloat(t) * (t.endsWith("rem") ? 16 : 1)
  }
  const product = () => {
    let v = atom()
    while (tokens[at] === "*" || tokens[at] === "/")
      v = tokens[at++] === "*" ? v * atom() : v / atom()
    return v
  }
  const sum = () => {
    let v = product()
    while (tokens[at] === "+" || tokens[at] === "-")
      v = tokens[at++] === "+" ? v + product() : v - product()
    return v
  }
  const n = Math.round(sum() * 1000) / 1000
  if (!ok || at !== tokens.length || !Number.isFinite(n)) return null
  return { n, unit: px ? "px" : "" }
}

/** @param {string} value */
const cssLength = (value) => {
  const m = measure(value)
  return m ? `${m.n}${m.unit}` : null
}
/** @param {string} value */
const cssPx = (value) => {
  const m = measure(value)
  return m && (m.unit || m.n === 0) ? `${Math.max(0, m.n)}px` : null
}

/**
 * What a stylesheet's @theme offers. `css` is it and what it imports.
 * @param {string} css
 */
function readTheme(css) {
  const text = noComments(css)
  const theme = varsIn(text, /@theme\b[^{;]*\{/g)
  const vars = {
    "--radius": "0.625rem", // canvas.css's fallback
    ...varsIn(text, /(?:^|[\s,}])(?::root|html)\b[^{};]*\{/g),
    ...theme,
  }
  /** @type {Vars} */
  const fallbacks = {}
  /**
   * The variable to use for a theme entry. An `inline` theme's own variables
   * aren't in the page, so what they point at is used; and Tailwind leaves
   * out ones nothing uses yet, so their values come along as fallbacks.
   * @param {string} name
   * @param {string} value
   */
  const pointed = (name, value) => {
    const to = /^var\((--[\w-]+)\)$/.exec(value)?.[1]
    if (to && to !== name) return to
    fallbacks[name] = value
    return name
  }
  /** @param {string} prefix */
  const entries = (prefix) =>
    Object.entries(theme)
      .filter(
        ([k, v]) =>
          k.startsWith(prefix) &&
          v !== "initial" &&
          /^[a-z0-9][\w-]*$/i.test(k.slice(prefix.length)) &&
          !k.slice(prefix.length).includes("--")
      )
      .map(([k, v]) => ({ key: k, name: k.slice(prefix.length), value: v }))

  const colors = entries("--color-").map(({ key, name, value }) => ({
    name,
    cssVar: pointed(key, value),
  }))
  const shadows = entries("--shadow-").map(({ key, name, value }) => ({
    name,
    cssVar: pointed(key, value),
  }))
  /** @param {{ name: string, value: string }} e */
  const sized = ({ name, value }) => {
    const v = cssPx(resolve(value, vars))
    return v ? [{ name, value: v }] : []
  }
  const text_ = entries("--text-").flatMap(({ key, name, value }) => {
    const size = cssPx(resolve(value, vars))
    if (!size) return []
    /** @param {string} part */
    const extra = (part) => {
      const v = theme[`${key}--${part}`]
      return v === undefined ? null : resolve(v, vars)
    }
    const weight = Number(extra("font-weight"))
    const tracking = extra("letter-spacing")
    return [
      {
        name,
        size,
        weight: weight || null,
        lineHeight: cssLength(extra("line-height") ?? "x"),
        tracking:
          tracking && /^-?\d*\.?\d+(px|em)$/.test(tracking)
            ? tracking.replace(/^(-?)\./, "$10.")
            : null,
      },
    ]
  })
  const base = theme["--spacing"]
    ? parseFloat(cssPx(resolve(theme["--spacing"], vars)) ?? "")
    : NaN
  return {
    colors,
    radii: entries("--radius-").flatMap(sized),
    shadows,
    text: text_,
    spacing: base > 0 ? base : null,
    steps: entries("--spacing-").flatMap(sized),
    fallbacks,
  }
}

/**
 * A stylesheet with what it imports put in place, and every file read. The
 * canvas's own layer is left out: its names aren't the app's.
 * @param {string} file
 * @param {Set<string>} [seen]
 * @returns {string}
 */
function withImports(file, seen = new Set()) {
  if (seen.has(file) || !fs.existsSync(file)) return ""
  seen.add(file)
  return noComments(fs.readFileSync(file, "utf8")).replace(
    /@import\s+(?:url\()?["']([^"']+)["'][^;]*;?/g,
    (_, spec) => {
      if (/canvas\/canvas\.css$/.test(spec) || /^https?:/.test(spec)) return ""
      if (spec === "tailwindcss" || spec.startsWith("tailwindcss/")) return ""
      if (spec.startsWith("."))
        return withImports(path.resolve(path.dirname(file), spec), seen)
      // A shared package's theme: @import "@acme/ui/theme.css".
      try {
        return withImports(createRequire(file).resolve(spec), seen)
      } catch {
        return ""
      }
    }
  )
}

/**
 * The app's global stylesheet: the one importing Tailwind, nearest the app/
 * folder when there are several.
 * @param {string} root
 */
function mainStylesheet(root) {
  return projectFolders(root)
    .flatMap((dir) => projectFiles(dir, /\.css$/))
    .filter((f) =>
      /@import\s+["']tailwindcss["']/.test(fs.readFileSync(f, "utf8"))
    )
    .sort((a, b) => {
      const depth = (/** @type {string} */ f) =>
        f.split(path.sep).length - (/[\\/]app[\\/]/.test(f) ? 100 : 0)
      return depth(a) - depth(b)
    })[0]
}

/**
 * @this {{ addDependency(file: string): void }}
 */
function readThemeLoader() {
  const file = mainStylesheet(process.cwd())
  if (!file) return "export const APP_THEME = null\n"
  /** @type {Set<string>} */
  const seen = new Set()
  const theme = readTheme(withImports(file, seen))
  for (const f of seen) this.addDependency(f)
  return `export const APP_THEME = ${JSON.stringify(theme, null, 2)}\n`
}

module.exports = Object.assign(readThemeLoader, {
  readTheme,
  measure,
  withImports,
  mainStylesheet,
})

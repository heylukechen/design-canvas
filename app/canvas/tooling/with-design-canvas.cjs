// The canvas's Next.js wiring, as a config wrapper:
//
//   export default withDesignCanvas(nextConfig)
//
// In `next dev` it adds the source-tag loader (source-tag-loader.cjs) to the
// canvas previews and the components they're made of, and turns the editor
// on. A production build leaves both out, so the app's pages ship no
// data-src attributes and no editor code, and /canvas is a read-only board.
// NEXT_PUBLIC_CANVAS_EDITOR=1 keeps them in a build (a shared preview, say);
// =0 drops them in dev too.
//
// CommonJS, so any next.config (.ts, .mjs, .js) can load it. The JSDoc types
// keep it clean in apps that type-check their .cjs files (checkJs).

/* eslint-disable @typescript-eslint/no-require-imports */
const path = require("node:path")

const DEV = "phase-development-server"
const TAG_LOADER = path.join(__dirname, "source-tag-loader.cjs")

// Where an app keeps its own components: tagged, so an edit inside a card
// names the component's own line. The canvas itself (its viewport, each
// card's frame, the editor's UI) and API routes stay untagged.
const INCLUDE = /(^|\/)(app|components)\//
const CANVAS = /app\/canvas\/|app\/api\//

/**
 * Next's rule value is one rule, a list of rules, or a list of loaders.
 * @param {any} value
 * @returns {any[]}
 */
function asRules(value) {
  if (value === undefined) return []
  if (!Array.isArray(value)) return [value]
  const isRule = (/** @type {any} */ v) =>
    v && typeof v === "object" && "loaders" in v
  return value.every(isRule) ? value : [{ loaders: value }]
}

/**
 * @param {Record<string, any>} config
 * @param {string} phase
 * @param {RegExp} include
 */
function wire(config, phase, include) {
  const flag = process.env.NEXT_PUBLIC_CANVAS_EDITOR
  const on = flag === "1" || (flag !== "0" && phase === DEV)
  const env = { ...config.env, NEXT_PUBLIC_CANVAS_EDITOR: on ? "1" : "0" }
  if (!on) return { ...config, env }

  const turbopack = config.turbopack || {}
  const rules = { ...turbopack.rules }
  rules["*.tsx"] = [
    ...asRules(rules["*.tsx"]),
    {
      // Canvas previews: data-src="file:line:col" on every element, so a
      // click on the canvas maps back to its source line.
      condition: { path: /app\/canvas\/previews\// },
      loaders: [TAG_LOADER],
    },
    {
      condition: {
        all: [{ not: "foreign" }, { path: include }, { not: { path: CANVAS } }],
      },
      loaders: [TAG_LOADER],
    },
  ]
  return { ...config, env, turbopack: { ...turbopack, rules } }
}

/**
 * Wrap a Next.js config (an object, or a function of the phase) with the
 * canvas's wiring. `include` is the paths whose components get tagged
 * (default: anything under an app/ or components/ folder).
 * @param {any} [config]
 * @param {{ include?: RegExp }} [options]
 */
function withDesignCanvas(config = {}, { include = INCLUDE } = {}) {
  return (/** @type {string} */ phase, /** @type {unknown} */ ctx) => {
    const base = typeof config === "function" ? config(phase, ctx) : config
    return base && typeof base.then === "function"
      ? base.then((/** @type {any} */ c) => wire(c || {}, phase, include))
      : wire(base || {}, phase, include)
  }
}

module.exports = { withDesignCanvas }

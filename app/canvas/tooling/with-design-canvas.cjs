// The canvas's Next.js wiring, as a config wrapper:
//
//   export default withDesignCanvas(nextConfig)
//
// Everywhere, it turns the app's *.canvas.tsx files into cards
// (find-cards.cjs). In `next dev` it adds the source-tag loader (source-tag-loader.cjs) to the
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
const CARD_LOADER = path.join(__dirname, "find-cards.cjs")
const COMPONENTS_LOADER = path.join(__dirname, "read-components.cjs")
const THEME_LOADER = path.join(__dirname, "read-theme.cjs")

// Where an app keeps its own components: tagged, so an edit inside a card
// names the component's own line. The canvas itself (its viewport, each
// card's frame, the editor's UI) and API routes stay untagged.
const INCLUDE = /(^|\/)(app|components)\//
const CANVAS = /app\/canvas\/|app\/api\//
// Cards: the canvas's previews, and *.canvas.tsx files anywhere.
const CARD = /app\/canvas\/previews\/|\.canvas\.tsx$/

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
 * @param {string[]} [components]
 */
function wire(config, phase, include, components) {
  const flag = process.env.NEXT_PUBLIC_CANVAS_EDITOR
  const on = flag === "1" || (flag !== "0" && phase === DEV)
  const env = { ...config.env, NEXT_PUBLIC_CANVAS_EDITOR: on ? "1" : "0" }
  const turbopack = config.turbopack || {}
  const rules = { ...turbopack.rules }
  // Assets draws the app's own components where it has them.
  const ownComponents = {
    loader: COMPONENTS_LOADER,
    options: components ? { folders: components } : {},
  }
  // The app's *.canvas.tsx files become cards (on the read-only board too),
  // and its Tailwind theme the panel's tokens.
  rules["*.ts"] = [
    ...asRules(rules["*.ts"]),
    {
      condition: { path: /canvas\/found-cards\.ts$/ },
      loaders: [CARD_LOADER],
    },
    {
      condition: { path: /canvas\/app-theme\.ts$/ },
      loaders: [THEME_LOADER],
    },
    {
      condition: { path: /canvas\/app-components\.ts$/ },
      loaders: [ownComponents],
    },
  ]
  rules["*.tsx"] = [
    ...asRules(rules["*.tsx"]),
    {
      condition: { path: /canvas\/library\.tsx$/ },
      loaders: [ownComponents],
    },
  ]
  if (!on) return { ...config, env, turbopack: { ...turbopack, rules } }

  rules["*.tsx"] = [
    ...asRules(rules["*.tsx"]),
    {
      // Canvas previews: data-src="file:line:col" on every element, so a
      // click on the canvas maps back to its source line.
      condition: { path: CARD },
      loaders: [TAG_LOADER],
    },
    {
      condition: {
        all: [
          { not: "foreign" },
          { path: include },
          { not: { path: CANVAS } },
          { not: { path: CARD } },
        ],
      },
      loaders: [TAG_LOADER],
    },
  ]
  return { ...config, env, turbopack: { ...turbopack, rules } }
}

/**
 * Wrap a Next.js config (an object, or a function of the phase) with the
 * canvas's wiring. `include` is the paths whose components get tagged
 * (default: anything under an app/ or components/ folder). `components` is the
 * folders whose components Assets offers (default: components/ui).
 * @param {any} [config]
 * @param {{ include?: RegExp, components?: string[] }} [options]
 */
function withDesignCanvas(config = {}, { include = INCLUDE, components } = {}) {
  return (/** @type {string} */ phase, /** @type {unknown} */ ctx) => {
    const base = typeof config === "function" ? config(phase, ctx) : config
    return base && typeof base.then === "function"
      ? base.then((/** @type {any} */ c) =>
          wire(c || {}, phase, include, components)
        )
      : wire(base || {}, phase, include, components)
  }
}

module.exports = { withDesignCanvas }

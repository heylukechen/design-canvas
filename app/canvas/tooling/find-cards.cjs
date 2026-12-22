// Turbopack loader for ../found-cards.ts: replaces it with an import of every
// *.canvas.tsx file in the app, so a card is one file with nothing to
// register. Wired up by with-design-canvas.cjs, in dev and in builds.
//
// The folders and card files it read are reported to Turbopack, so adding,
// renaming or removing a card shows up without a restart (a new top-level
// folder does need one).

// Turbopack runs loaders as CommonJS, so this file uses require().
/* eslint-disable @typescript-eslint/no-require-imports */
const { createHash } = require("node:crypto")
const fs = require("node:fs")
const path = require("node:path")

const CARD_FILE = /\.canvas\.tsx$/
// Never an app's own source: packages, build output, static files.
const SKIP = new Set([
  "node_modules",
  "public",
  "out",
  "build",
  "dist",
  "coverage",
  "canvas-changes",
])
const MAX_ID = 40

/** @param {import("node:fs").Dirent} entry */
const isSource = (entry) =>
  entry.isDirectory() && !entry.name.startsWith(".") && !SKIP.has(entry.name)

/**
 * The project's own top-level folders.
 * @param {string} root
 * @returns {string[]}
 */
function projectFolders(root) {
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter(isSource)
    .map((d) => path.join(root, d.name))
    .sort()
}

/**
 * Every file under a folder whose name matches, as absolute paths.
 * @param {string} dir
 * @param {RegExp} name
 * @returns {string[]}
 */
function projectFiles(dir, name) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const full = path.join(dir, d.name)
    if (isSource(d)) return projectFiles(full, name)
    return d.isFile() && name.test(d.name) ? [full] : []
  })
}

/**
 * A card file's id, from its path: components/pricing-table.canvas.tsx is
 * "components-pricing-table". A long one is cut and given a short hash, to
 * stay unique within the length a page's storage allows.
 * @param {string} rel
 */
function cardId(rel) {
  const id = rel
    .replace(CARD_FILE, "")
    .replace(/^src\//, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
  if (id && id.length <= MAX_ID) return id
  const hash = createHash("sha256").update(rel).digest("hex").slice(0, 6)
  return `${id.slice(0, MAX_ID - 7).replace(/-$/, "") || "card"}-${hash}`
}

/**
 * A file's exported names in the order they're written (a module's own keys
 * come back sorted by letter), so Loading, Empty, Error stay in that order.
 * @param {string} source
 * @returns {string[]}
 */
function exportOrder(source) {
  const re =
    /^export\s+(?:(default)\b|(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z_$][\w$]*))/gm
  return [...source.matchAll(re)].map((m) => m[1] || m[2] || "")
}

/**
 * The module that takes found-cards.ts's place.
 * @param {string} root the project's folder
 * @param {string} from the folder found-cards.ts is in
 * @param {string[]} files
 */
function cardModule(root, from, files) {
  const posix = (/** @type {string} */ p) => p.split(path.sep).join("/")
  const lines = files.map((file, i) => {
    const rel = posix(path.relative(root, file))
    const spec = posix(path.relative(from, file)).replace(/\.tsx$/, "")
    return {
      load: `import * as m${i} from ${JSON.stringify(spec.startsWith(".") ? spec : `./${spec}`)}`,
      entry: `  { id: ${JSON.stringify(cardId(rel))}, file: ${JSON.stringify(rel)}, order: ${JSON.stringify(exportOrder(fs.readFileSync(file, "utf8")))}, module: m${i} },`,
    }
  })
  return [
    ...lines.map((l) => l.load),
    "export const FOUND = [",
    ...lines.map((l) => l.entry),
    "]",
    "",
  ].join("\n")
}

/**
 * @this {{ resourcePath: string, addDependency(file: string): void, addContextDependency(dir: string): void }}
 */
function findCardsLoader() {
  const root = process.cwd()
  const folders = projectFolders(root)
  const files = folders.flatMap((dir) => projectFiles(dir, CARD_FILE)).sort()
  for (const dir of folders) this.addContextDependency(dir)
  for (const file of files) this.addDependency(file)
  return cardModule(root, path.dirname(this.resourcePath), files)
}

module.exports = Object.assign(findCardsLoader, {
  projectFolders,
  projectFiles,
  cardId,
  exportOrder,
  cardModule,
})

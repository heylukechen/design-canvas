#!/usr/bin/env node
// Checks a saved change list against the code before it's applied. Each
// edit names a source line as path:line:col, with the JSX tag that was
// there; once the code has moved on, that line may hold something else. This
// says, for every source line, whether the tag is still there, where it has
// moved to, or that it's gone, and lists each file's edits bottom-up, the
// order to apply them in so one edit doesn't shift the lines of the next.
//
//   node <canvas>/tooling/check-changes.mjs [change list]
//
// With no file it takes the newest canvas-changes/*.md. Paths in the list are
// relative to the app's folder, the one holding canvas-changes/. Node
// built-ins only: it runs in any app the canvas is installed in.

import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

/**
 * @typedef {{ src: string, file: string, line: number, col: number,
 *   tag: string | null, stale: boolean }} Entry
 * @typedef {{ status: "ok" }
 *   | { status: "moved", line: number, col: number, of: number }
 *   | { status: "gone" }
 *   | { status: "no-file" }
 *   | { status: "unchecked", found: string | null }} Place
 */

const SOURCE =
  /^Source: `([^`]+?):(\d+):(\d+)`(?:\s*·\s*`<([A-Za-z_$][\w$.:-]*)>`)?/
const NAME_CHAR = /[\w$.:-]/
const STALE = "## Not found in the current code"

/**
 * Every source line a change list names, once each, in the order given,
 * and the image files it refers to.
 * @param {string} md
 */
export function parseChangeList(md) {
  /** @type {Entry[]} */
  const entries = []
  /** @type {string[]} */
  const images = []
  const seen = new Set()
  let stale = false
  let inImages = false
  for (const line of md.split("\n")) {
    if (line.startsWith("## ")) {
      stale = line.startsWith(STALE)
      inImages = line.startsWith("## New images")
    }
    const m = line.match(SOURCE)
    if (m) {
      const [, file = "", l = "", c = "", tag] = m
      const src = `${file}:${l}:${c}`
      if (seen.has(src)) continue
      seen.add(src)
      entries.push({
        src,
        file,
        line: Number(l),
        col: Number(c),
        tag: tag ?? null,
        stale,
      })
      continue
    }
    const image = inImages && line.match(/^- `([\w.-]+)`/)
    if (image && image[1]) images.push(image[1])
    for (const fill of line.matchAll(/image fill: [^;]*?; file ([\w.-]+)\)/g))
      if (fill[1]) images.push(fill[1])
  }
  return { entries, images: [...new Set(images)] }
}

/**
 * The JSX tag name that starts at a 1-based line and column, if any.
 * @param {string[]} lines
 * @param {number} line
 * @param {number} col
 */
function tagAt(lines, line, col) {
  const text = lines[line - 1]
  if (text === undefined || text[col - 2] !== "<") return null
  const m = text.slice(col - 1).match(/^[A-Za-z_$][\w$.:-]*/)
  return m ? m[0] : null
}

/**
 * Where an entry's tag is in the file's current text.
 * @param {string | null} source the file's text, or null when it's missing
 * @param {Entry} entry
 * @returns {Place}
 */
export function locate(source, entry) {
  if (source === null) return { status: "no-file" }
  const lines = source.split("\n")
  const here = tagAt(lines, entry.line, entry.col)
  if (!entry.tag) return { status: "unchecked", found: here }
  if (here === entry.tag) return { status: "ok" }
  /** @type {{ line: number, col: number }[]} */
  const found = []
  lines.forEach((text, i) => {
    let at = text.indexOf(`<${entry.tag}`)
    while (at >= 0) {
      const next = text[at + 1 + (entry.tag?.length ?? 0)]
      if (next === undefined || !NAME_CHAR.test(next))
        found.push({ line: i + 1, col: at + 2 })
      at = text.indexOf(`<${entry.tag}`, at + 1)
    }
  })
  if (!found.length) return { status: "gone" }
  const distance = (/** @type {{ line: number, col: number }} */ p) =>
    Math.abs(p.line - entry.line) * 1000 + Math.abs(p.col - entry.col)
  const best = found.reduce((a, b) => (distance(b) < distance(a) ? b : a))
  return { status: "moved", line: best.line, col: best.col, of: found.length }
}

/**
 * One source line's state, in words.
 * @param {Place} p
 * @param {string} tag
 * @param {boolean} shared another edit in the list resolves to the same tag
 */
function describe(p, tag, shared) {
  switch (p.status) {
    case "ok":
      return "ok"
    case "moved":
      return `moved: now :${p.line}:${p.col}${p.of > 1 ? ` (the nearest of ${p.of})` : ""}; check its From values match${shared ? " (another edit here names that tag too, so this may be one that's gone)" : ""}`
    case "gone":
      return `gone: no ${tag} in the file now; find it by its From values`
    case "no-file":
      return "file not found"
    case "unchecked":
      return `not checked: the line has ${p.found ? `<${p.found}>` : "no tag"} at that column`
  }
}

/**
 * The app's folder for a change list: the one holding canvas-changes/.
 * @param {string} listPath
 */
export function rootOf(listPath) {
  let dir = path.dirname(path.resolve(listPath))
  if (path.basename(dir) === "applied") dir = path.dirname(dir)
  return path.basename(dir) === "canvas-changes"
    ? path.dirname(dir)
    : process.cwd()
}

/**
 * The report: each file's source lines bottom-up, with where they are now.
 * @param {string} md
 * @param {(file: string) => string | null} read a file's text by app path
 * @param {(name: string) => boolean} hasImage whether an image was saved
 */
export function report(md, read, hasImage) {
  const { entries, images } = parseChangeList(md)
  const out = []
  /** @type {Record<Place["status"], number>} */
  const counts = { ok: 0, moved: 0, gone: 0, "no-file": 0, unchecked: 0 }
  const files = [...new Set(entries.map((e) => e.file))]
  if (entries.length)
    out.push(
      "Where each edit goes. Apply each file's edits in the order listed",
      "(bottom-up), so one edit doesn't move the lines of those still to do.",
      ""
    )
  for (const file of files) {
    const source = read(file)
    const placed = entries
      .filter((e) => e.file === file)
      .map((e) => ({ e, p: locate(source, e) }))
      .map(({ e, p }) => ({ e, p, at: p.status === "moved" ? p.line : e.line }))
      .sort((a, b) => b.at - a.at || b.e.col - a.e.col)
    const at = (/** @type {{ e: Entry, p: Place }} */ { e, p }) =>
      p.status === "moved" ? `${p.line}:${p.col}` : `${e.line}:${e.col}`
    const named = placed.filter(
      ({ p }) => p.status === "ok" || p.status === "moved"
    )
    out.push(file)
    for (const { e, p } of placed) {
      const shared = named.filter((n) => at(n) === at({ e, p })).length > 1
      counts[p.status]++
      const tag = e.tag ? `<${e.tag}>` : "(no tag recorded)"
      const was = e.stale ? " (saved as not found)" : ""
      out.push(
        `  :${e.line}:${e.col}  ${tag}  ${describe(p, tag, shared)}${was}`
      )
    }
    out.push("")
  }
  if (images.length) {
    const missing = images.filter((n) => !hasImage(n))
    out.push(
      `Images (in canvas-changes/assets/): ${images.join(", ")}${missing.length ? `. Not saved: ${missing.join(", ")}; ask the designer for those` : ""}`,
      ""
    )
  }
  const summary = Object.entries(counts)
    .filter(([, n]) => n)
    .map(([s, n]) => `${n} ${s === "no-file" ? "in a missing file" : s}`)
  out.push(
    entries.length
      ? `${entries.length} source line${entries.length > 1 ? "s" : ""}: ${summary.join(", ")}.`
      : "No source lines: this list only has new elements, references or notes."
  )
  return out.join("\n")
}

/**
 * Change lists not yet applied, newest first.
 * @param {string} dir the canvas-changes folder
 */
export function pending(dir) {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => path.join(dir, f))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
}

/** @param {string[]} argv */
function main(argv) {
  const given = argv.find((a) => !a.startsWith("--"))
  const lists = given ? [path.resolve(given)] : pending("canvas-changes")
  const list = lists[0]
  if (!list || !fs.existsSync(list)) {
    console.error(
      given
        ? `No change list at ${given}.`
        : "No change list in canvas-changes/. Save one from /canvas → Changes → Save (in dev), or pass a file."
    )
    process.exit(1)
  }
  const root = rootOf(list)
  /** @param {string} file */
  const read = (file) => {
    const full = path.join(root, file)
    return fs.existsSync(full) ? fs.readFileSync(full, "utf8") : null
  }
  /** @param {string} name */
  const hasImage = (name) =>
    fs.existsSync(path.join(root, "canvas-changes", "assets", name))
  console.log(`Change list: ${path.relative(process.cwd(), list)}`)
  if (lists.length > 1)
    console.log(
      `Also not applied yet: ${lists
        .slice(1)
        .map((f) => path.basename(f))
        .join(", ")}`
    )
  console.log("")
  console.log(report(fs.readFileSync(list, "utf8"), read, hasImage))
}

const entry = process.argv[1] && fs.realpathSync(process.argv[1])
if (entry === fs.realpathSync(fileURLToPath(import.meta.url)))
  main(process.argv.slice(2))

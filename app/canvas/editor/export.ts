// Canvas edits as a Markdown change list for Claude (or anyone) to apply to
// the source: one section per source line, each change as from → to with the
// token and the CSS it maps to.

import { CARDS } from "../cards"
import type { Annotation } from "./annotations-store"
import {
  type AutoLayout,
  isShapeSrc,
  SHAPE_NAMES,
  shapeName,
  shapes,
  shapeSrc,
} from "./shapes-store"
import { components, componentSrc, isComponentSrc } from "./components-store"
import { inFlow } from "./nesting"
import { libraryEntry, withDefaults } from "../library"
import { isTextSrc, texts, textSrc } from "./texts-store"
import { isImportSrc, loadImports, parseInnerSrc } from "./imports-store"
import { shortSrc, type ChangeRecord } from "./editor-store"
import { imageSrc, images, isImageSrc } from "./images-store"
import { ownText } from "./own-text"

const itemName = (id: string) => CARDS.find((i) => i.id === id)?.name ?? id

const css = (props: Record<string, string>) =>
  Object.entries(props)
    .map(([prop, value]) => `${prop}: ${value}`)
    .join("; ")

// Pipes would break the table.
const cell = (s: string) => s.replace(/\|/g, "\\|")

/** How many elements a source line renders on the canvas right now. */
const rendered = (src: string) =>
  document.querySelectorAll(`[data-src="${CSS.escape(src)}"]`).length

/** A prop as a JSX attribute: variant="secondary", disabled, open={false}. */
export const jsxAttr = (name: string, value: string | boolean) =>
  value === true
    ? name
    : value === false
      ? `${name}={false}`
      : `${name}="${value}"`

function row(r: ChangeRecord) {
  if (r.prop) {
    return `| ${cell(r.label)} | ${cell(r.from)} | ${cell(r.to)} | prop: \`${cell(jsxAttr(r.prop.name, r.prop.value))}\` |`
  }
  if (r.text === undefined) {
    return `| ${cell(r.label)} | ${cell(r.from)} | ${cell(r.to)} | \`${cell(css(r.props))}\` |`
  }
  // A line that renders several elements fills them from data or props, so
  // say which one was typed in.
  const count = rendered(r.src)
  const which =
    count > 1
      ? ` (element ${(r.index ?? 0) + 1} of ${count}, in "${itemName(r.item)}")`
      : ""
  return `| ${cell(r.label + which)} | “${cell(r.from)}” | “${cell(r.to)}” | — |`
}

/**
 * The JSX tag written at a source line (\`Button\`, not the \`button\` it
 * renders): saved with the edit, or read off the page.
 */
function layerOf(src: string, records: ChangeRecord[]) {
  return (
    records.find((r) => r.layer)?.layer ??
    document
      .querySelector(`[data-src="${CSS.escape(src)}"]`)
      ?.getAttribute("data-layer") ??
    null
  )
}

/** The source line and its JSX tag, which check-changes.mjs reads back. */
const sourceLine = (src: string, layer: string | null) =>
  `Source: \`${src}\`${layer ? ` · \`<${layer}>\`` : ""}`

function section(src: string, records: ChangeRecord[], level = "##") {
  const { tag, item } = records[0]!
  const layer = layerOf(src, records)
  const hasText = records.some((r) => r.text !== undefined)
  return [
    `${level} ${shortSrc(src)} · \`<${layer ?? tag}>\` in "${itemName(item)}"`,
    "",
    sourceLine(src, layer),
    "",
    "| Change | From | To | CSS |",
    "| --- | --- | --- | --- |",
    ...records.map(row),
    "",
    ...(hasText
      ? [
          "Text changes the copy at its source: the literal on this line, or the",
          "data, prop or helper it renders from.",
          "",
        ]
      : []),
  ]
}

function bySource(records: ChangeRecord[]) {
  const lines = new Map<string, ChangeRecord[]>()
  for (const r of records) lines.set(r.src, [...(lines.get(r.src) ?? []), r])
  return lines
}

/** One line per annotation: what it is, what it's near, and a note's words. */
export function describeAnnotation(a: Annotation) {
  const at = a.near?.label
  switch (a.kind) {
    case "note":
      return `Note${at ? ` on ${at}` : ""}: “${a.text.replace(/\s+/g, " ")}”`
    case "arrow":
      return `Arrow (${a.color})${at ? ` pointing at ${at}` : ""}`
    case "box":
      return `Box (${a.color})${at ? ` around ${at}` : ""}`
    case "pen":
      return `Pen mark (${a.color})${at ? ` starting at ${at}` : ""}`
  }
}

/**
 * Where a canvas-made element sits: in a frame or group (by its Figma-style
 * name, in its flow or at x / y), on a card, or loose on the canvas.
 */
function whereIs(n: {
  item: string | null
  parent?: string
  order?: number
  x: number
  y: number
  fillX?: boolean
  fillY?: boolean
  abs?: boolean
  minW?: number
  maxW?: number
  minH?: number
  maxH?: number
}) {
  const at = `${Math.round(n.x)} × ${Math.round(n.y)} px from its top-left`
  if (n.parent) {
    const p = shapes.list.find((s) => s.id === n.parent)
    const name = p ? shapeName(p) : "a frame"
    const fills =
      n.fillX && n.fillY
        ? ", filling its width and height"
        : n.fillX
          ? ", filling its width"
          : n.fillY
            ? ", filling its height"
            : ""
    if (n.abs && shapes.list.find((s) => s.id === n.parent)?.auto)
      return `inside ${name}, ${at}, ignoring its auto layout`
    return inFlow(n)
      ? `inside ${name}, item ${(n.order ?? 0) + 1} of its auto layout${fills}${limitsText(n) ? `, ${limitsText(n)}` : ""}`
      : `inside ${name}, ${at}`
  }
  return n.item
    ? `in "${itemName(n.item)}", ${at}`
    : "on the canvas, outside any card"
}

/** Text elements made with the Text tool: what to add, where, and its styles. */
function newTextsSection(changes: ChangeRecord[]) {
  if (!texts.list.length) return []
  const out = [
    "## New text elements",
    "",
    "Text the designer added on the canvas. Add each as a real element in the",
    "card named, placed as described, using design-system classes for its styles.",
    "",
  ]
  for (const t of texts.list) {
    const el = document.querySelector(
      `[data-canvas-text="${CSS.escape(t.id)}"]`
    )
    const words = ((el && ownText(el)) || t.text).replace(/\n/g, " / ")
    const styles = changes
      .filter((r) => r.src === textSrc(t.id) && r.text === undefined)
      .map((r) => `${r.label}: ${r.to}`)
    const where = whereIs(t)
    const box = `${t.w ? `, in a ${Math.round(t.w)} px wide box that wraps` : ""}${
      t.list
        ? `, as a ${t.list === "bullet" ? "bulleted" : "numbered"} list (each “ / ” is a new item)`
        : ""
    }`
    out.push(
      `- “${words}” ${where}${box} — ${styles.length ? styles.join(", ") : "default body text"}`
    )
  }
  out.push("")
  return out
}

/** The file name an image is saved under in canvas-changes/assets/. */
export const assetName = (id: string, name: string) =>
  `${id}-${
    name
      .replace(/[^\w.-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "image"
  }`

/** Images added on the canvas: the file, where it goes, its size and styles. */
function newImagesSection(changes: ChangeRecord[]) {
  if (!images.list.length) return []
  const out = [
    "## New images",
    "",
    "Images the designer added on the canvas. Add each to the project (from",
    "canvas-changes/assets/ when saved locally; otherwise ask the designer for",
    "the file) and place it in the card named, with the styles listed.",
    "",
  ]
  for (const img of images.list) {
    const el = document.querySelector<HTMLElement>(
      `[data-canvas-image="${CSS.escape(img.id)}"]`
    )
    const size = el
      ? `${el.offsetWidth} × ${el.offsetHeight} px`
      : `${Math.round(img.w)} × ${Math.round(img.h)} px`
    const styles = changes
      .filter((r) => r.src === imageSrc(img.id) && r.control !== "img-size")
      .map((r) => `${r.label}: ${r.to}`)
    const where = whereIs(img)
    out.push(
      `- \`${assetName(img.id, img.name)}\` (${img.natW} × ${img.natH} original) ${where}, shown at ${size} — ${styles.length ? styles.join(", ") : "fit: cover"}`
    )
  }
  out.push("")
  return out
}

/**
 * Edits made inside a sent element: they belong at the element's real source
 * line, so they read like card edits, grouped under the reference.
 */
function referenceEditsSection(changes: ChangeRecord[]) {
  const list = loadImports()
  const out: string[] = []
  for (const t of list) {
    if (t.kind !== "dom") continue
    const mine = changes.filter((r) => parseInnerSrc(r.src)?.id === t.id)
    if (!mine.length) continue
    const figma = t.route === "Figma"
    out.push(
      `## Edits on ${t.layer} from ${t.route}`,
      "",
      figma
        ? "Made on the frame pasted from Figma. Build the frame with these edits; each is named by its Figma layer."
        : `Made on the reference sent from ${t.route}. Apply them in the app at the source line given, as for the cards above.`,
      ""
    )
    for (const [src, records] of bySource(mine)) {
      const real = parseInnerSrc(src)?.src ?? src
      if (figma) {
        const layer =
          document
            .querySelector(`[data-src="${CSS.escape(src)}"]`)
            ?.getAttribute("data-layer") ?? records[0]!.tag
        out.push(
          `### Layer “${layer}” · \`<${records[0]!.tag}>\``,
          "",
          "| Change | From | To | CSS |",
          "| --- | --- | --- | --- |",
          ...records.map(row),
          ""
        )
        continue
      }
      const layer = layerOf(src, records)
      out.push(
        `### ${shortSrc(real)} · \`<${layer ?? records[0]!.tag}>\``,
        "",
        sourceLine(real, layer),
        "",
        "| Change | From | To | CSS |",
        "| --- | --- | --- | --- |",
        ...records.map(row),
        ""
      )
    }
  }
  return out
}

/** Things brought in for Claude to rebuild as live canvas cards. */
function importsSection() {
  const list = loadImports()
  if (!list.length) return []
  const out = [
    "## Bring in as live cards",
    "",
    "The designer brought these onto the canvas as references. Rebuild each as",
    "a new canvas card (a *.canvas.tsx file) rendering the real",
    "component, or design-system components, with mock data — not a copy of",
    "the snapshot markup.",
    "",
  ]
  for (const t of list) {
    // In a frame or on a card when the designer put it there.
    const at =
      (t.parent || t.item) && t.x !== undefined && t.y !== undefined
        ? ` — placed ${whereIs({ ...t, item: t.item ?? null, x: t.x, y: t.y })}`
        : ""
    out.push(
      (t.kind === "dom" && t.route === "Figma"
        ? `- Figma frame “${t.layer}”${t.fileKey ? ` (file ${t.fileKey}; ask the designer for a link to read it with the Figma tools)` : ""}, ${t.w} × ${t.h} px, pasted as editable layers — its structure is on the canvas${t.text ? ` (“${t.text.slice(0, 120)}”)` : ""}`
        : t.kind === "dom"
          ? `- \`${t.layer}\` from ${t.route} — rendered at \`${t.src}\`, ${t.w} × ${t.h} px${t.text ? ` (“${t.text.slice(0, 120)}”)` : ""}`
          : `- Figma frame “${t.name}” — ${t.url}${t.nodeId ? ` (node ${t.nodeId})` : ""}: read it with the Figma tools and build it from design-system components`) +
        at
    )
  }
  out.push("")
  return out
}

/** Min and max sizes in words, or "". */
function limitsText(n: {
  minW?: number
  maxW?: number
  minH?: number
  maxH?: number
}) {
  return [
    n.minW ? `min width ${n.minW} px` : "",
    n.maxW ? `max width ${n.maxW} px` : "",
    n.minH ? `min height ${n.minH} px` : "",
    n.maxH ? `max height ${n.maxH} px` : "",
  ]
    .filter(Boolean)
    .join(", ")
}

/** An auto layout frame's settings in words. */
function autoText(a: AutoLayout) {
  const px = a.px ?? a.pad
  const py = a.py ?? a.pad
  return [
    a.dir === "row" ? "horizontal" : "vertical",
    `gap ${a.gap} px`,
    a.pt !== undefined ||
    a.pr !== undefined ||
    a.pb !== undefined ||
    a.pl !== undefined
      ? `padding ${a.pt ?? py} / ${a.pr ?? px} / ${a.pb ?? py} / ${a.pl ?? px} px (top / right / bottom / left)`
      : px === py
        ? `padding ${px} px`
        : `padding ${px} px across, ${py} px down`,
    `align ${a.align ?? "start"}`,
    `justify ${a.justify === "between" ? "space between" : (a.justify ?? "start")}`,
    a.wrap ? "wraps" : "",
    a.sizeW === "fixed" ? "fixed width" : "hugs its width",
    a.sizeH === "fixed" ? "fixed height" : "hugs its height",
  ]
    .filter(Boolean)
    .join(", ")
}

/** Shapes drawn on the canvas: what, where, its size and its styles. */
function newShapesSection(changes: ChangeRecord[]) {
  if (!shapes.list.length) return []
  const out = [
    "## New shapes",
    "",
    "Rectangles, ellipses, lines and frames the designer drew. Add each as an",
    "element in the card named (a frame is a container for what sits in it),",
    "placed as described, with design-system classes for its styles.",
    "",
  ]
  for (const s of shapes.list) {
    const styles = changes
      .filter((r) => r.src === shapeSrc(s.id))
      .map((r) => `${r.label}: ${r.to}`)
    const where = whereIs(s)
    const size =
      s.kind === "line"
        ? `${Math.round(s.w)} px long at ${Math.round(s.angle)}°`
        : `${Math.round(s.w)} × ${Math.round(s.h)} px`
    const extras = [
      s.clip ? "clips what sticks out of it" : "",
      s.rot ? `turned ${Math.round(s.rot)}°` : "",
      limitsText(s),
      s.fillImage
        ? `image fill: ${s.fillImage.name} (${s.fillImage.fit}; file ${assetName(s.fillImage.file, s.fillImage.name)})`
        : "",
      s.grid
        ? `${s.grid.cols}-column layout grid (gutter ${s.grid.gutter} px, margin ${s.grid.margin} px)`
        : "",
      s.pin
        ? `constraints: ${s.pin.h ?? "left"} / ${s.pin.v ?? "top"} of its frame`
        : "",
    ].filter(Boolean)
    out.push(
      `- ${shapeName(s)} (${SHAPE_NAMES[s.kind].toLowerCase()}), ${s.kind === "group" ? "holding the layers listed inside it" : size}${extras.length ? `, ${extras.join(", ")}` : ""}${s.auto ? `, auto layout: ${autoText(s.auto)}` : ""}, ${where} — ${styles.length ? styles.join(", ") : "default look"}`
    )
  }
  out.push("")
  return out
}

/** Design-system components placed from the Assets tab, as JSX to add. */
function newComponentsSection(changes: ChangeRecord[]) {
  if (!components.list.length) return []
  const out = [
    "## Design-system components to add",
    "",
    "Components the designer placed from the library. Add each as the JSX",
    "given, imported from the path named, where it's described.",
    "",
  ]
  for (const c of components.list) {
    const entry = libraryEntry(c.kind)
    const styles = changes
      .filter((r) => r.src === componentSrc(c.id))
      .map((r) => `${r.label}: ${r.to}`)
    const jsx = entry ? entry.jsx(withDefaults(entry, c.props)) : null
    out.push(
      `- ${entry?.name ?? c.kind}, ${whereIs(c)}${c.w ? `, ${Math.round(c.w)} px wide` : ""}${c.zoom ? `, scaled ${Math.round(c.zoom * 100) / 100}× (draw it that much larger, e.g. style={{ zoom: ${Math.round(c.zoom * 100) / 100} }} on a wrapper)` : ""}${styles.length ? ` — ${styles.join(", ")}` : ""}`
    )
    if (entry && jsx)
      out.push(`  - import from \`${entry.importFrom}\`: \`${jsx}\``)
    else out.push("  - not in the library any more: ask the designer")
  }
  out.push("")
  return out
}

function notesSection(notes: Annotation[]) {
  if (!notes.length) return []
  const byItem = new Map<string, Annotation[]>()
  for (const a of notes) {
    const key = a.item ? itemName(a.item) : "Canvas (no card)"
    byItem.set(key, [...(byItem.get(key) ?? []), a])
  }
  const out = [
    "## Notes",
    "",
    "Annotations the designer left on the canvas: feedback to act on along",
    "with the changes above, not edits themselves.",
    "",
  ]
  for (const [name, list] of byItem) {
    out.push(
      `### ${name}`,
      "",
      ...list.map((a) => `- ${describeAnnotation(a)}`),
      ""
    )
  }
  return out
}

export function exportMarkdown(
  changes: ChangeRecord[],
  stale: ChangeRecord[],
  notes: Annotation[] = []
) {
  const when = new Date().toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  })
  const out = [
    `# Canvas changes · ${when}`,
    "",
    "Edits made on /canvas. Apply each one at the source line given, using the",
    "design-system class for the token (see app/canvas/tokens.json; one that",
    "isn't there is in the app's Tailwind theme, so ocean-500 is bg-ocean-500)",
    "rather than an inline style. Line numbers are as they were at export; an",
    "edit on a line that renders several elements was made to all of them.",
    "In Claude Code, /apply-canvas-changes applies this list.",
    "",
  ]
  for (const [src, records] of bySource(
    changes.filter(
      (r) =>
        !isTextSrc(r.src) &&
        !isImageSrc(r.src) &&
        !isImportSrc(r.src) &&
        !isShapeSrc(r.src) &&
        !isComponentSrc(r.src)
    )
  ))
    out.push(...section(src, records))
  out.push(...newTextsSection(changes))
  out.push(...newImagesSection(changes))
  out.push(...newShapesSection(changes))
  out.push(...newComponentsSection(changes))
  out.push(...referenceEditsSection(changes))
  out.push(...importsSection())
  if (stale.length) {
    out.push(
      "## Not found in the current code",
      "",
      "These were saved against lines that have since moved or changed. Find",
      "the matching element before applying them.",
      ""
    )
    for (const [src, records] of bySource(stale))
      out.push(...section(src, records, "###"))
  }
  out.push(...notesSection(notes))
  return out.join("\n")
}

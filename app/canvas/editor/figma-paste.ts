// Frames copied in Figma (⌘C) and pasted on the canvas (⌘V), rebuilt as
// editable elements. Figma puts its own data on the clipboard as HTML: a
// base64 JSON comment (figmeta: the file key) and a base64 "fig-kiwi"
// archive — a kiwi schema and a message, each compressed — that holds the
// copied layers as NodeChanges: type, name, size, transform, paints, effects,
// auto layout and text. The format is Figma's own and undocumented, but it
// carries its schema, so it decodes without knowing it in advance; field
// names are read defensively and anything unexpected is skipped.
//
// The result is markup like a copied element's (see snapshot.ts): every
// layer tagged canvas-import/<id>/figma/<file>.tsx:<n>:1 with its layer name,
// so the editor selects, restyles and retypes it. Images and vectors aren't
// on the clipboard (only references), so they show as placeholders.

import { compileSchema, decodeBinarySchema } from "kiwi-schema"
import { inflateSync, unzlibSync } from "fflate"
import { decompress as unzstd } from "fzstd"

import tokens from "@/public/design-tokens/tokens.json"
import { innerSrc } from "./imports-store"
import { RADII } from "./tokens"

const META = ["<!--(figmeta)", "(/figmeta)-->"] as const
const DATA = ["<!--(figma)", "(/figma)-->"] as const
const MAX_NODES = 2000

export const isFigmaPaste = (html: string) => html.includes(DATA[0])

type Guid = { sessionID: number; localID: number }
type Color = { r: number; g: number; b: number; a: number }
type Paint = {
  type?: string
  color?: Color
  opacity?: number
  visible?: boolean
  stops?: { color: Color; position: number }[]
}
type Effect = {
  type?: string
  color?: Color
  offset?: { x: number; y: number }
  radius?: number
  spread?: number
  visible?: boolean
}
type Num = { value: number; units: string }
// The fields read here; the decoded objects carry many more.
type Node = {
  guid?: Guid
  parentIndex?: { guid: Guid; position: string }
  type?: string
  name?: string
  visible?: boolean
  opacity?: number
  internalOnly?: boolean
  size?: { x: number; y: number }
  transform?: Record<"m00" | "m01" | "m02" | "m10" | "m11" | "m12", number>
  fillPaints?: Paint[]
  strokePaints?: Paint[]
  strokeWeight?: number
  cornerRadius?: number
  rectangleTopLeftCornerRadius?: number
  rectangleTopRightCornerRadius?: number
  rectangleBottomLeftCornerRadius?: number
  rectangleBottomRightCornerRadius?: number
  effects?: Effect[]
  frameMaskDisabled?: boolean
  stackMode?: string
  stackSpacing?: number
  stackPadding?: number
  stackHorizontalPadding?: number
  stackVerticalPadding?: number
  stackPaddingRight?: number
  stackPaddingBottom?: number
  stackPrimaryAlignItems?: string
  stackJustify?: string
  stackCounterAlignItems?: string
  stackCounterAlign?: string
  stackPrimarySizing?: string
  stackCounterSizing?: string
  stackPositioning?: string
  stackChildPrimaryGrow?: number
  stackChildAlignSelf?: string
  textData?: {
    characters?: string
    /** Per character: 0 for the layer's own style, else a styleOverrideTable id. */
    characterStyleIDs?: number[]
    styleOverrideTable?: (Node & { styleID?: number })[]
  }
  /** Outlines as path commands, by index into the message's blobs. */
  fillGeometry?: { windingRule?: string; commandsBlob?: number }[]
  strokeGeometry?: { windingRule?: string; commandsBlob?: number }[]
  fontName?: { family?: string; style?: string }
  fontSize?: number
  lineHeight?: Num
  letterSpacing?: Num
  textAlignHorizontal?: string
  textAutoResize?: string
  textCase?: string
  textDecoration?: string
  symbolData?: { symbolID?: Guid; symbolOverrides?: Override[] }
  derivedSymbolData?: Override[]
  /** Newer files: the stable id an instance's overrides refer to. */
  overrideKey?: Guid
  /** An instance swapped to another component. */
  overriddenSymbolID?: Guid
  // Component properties: a component defines them, its layers bind to them,
  // and each instance assigns values (text, visibility, swaps).
  componentPropDefs?: { id?: Guid; initialValue?: PropValue }[]
  componentPropRefs?: {
    defID?: Guid
    componentPropNodeField?: string
    isDeleted?: boolean
  }[]
  componentPropAssignments?: { defID?: Guid; value?: PropValue }[]
}
type PropValue = {
  boolValue?: boolean
  textValue?: { characters?: string }
  guidValue?: Guid
}
type Override = Node & { guidPath?: { guids?: Guid[] } }

export type FigmaPaste = {
  name: string
  fileKey: string | null
  text: string
  w: number
  h: number
  html: string
}

type Path = { k: string; g: string }
const NO_PATH: Path = { k: "", g: "" }

const key = (g?: Guid) => (g ? `${g.sessionID}:${g.localID}` : "")

function base64(s: string) {
  const bin = atob(s.replace(/\s+/g, ""))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

const between = (html: string, [start, end]: readonly [string, string]) => {
  const i = html.indexOf(start)
  const j = html.indexOf(end, i)
  return i >= 0 && j > i ? html.slice(i + start.length, j) : null
}

/** Figma compresses with raw deflate, and with zstd in newer versions. */
function inflate(bytes: Uint8Array) {
  if (bytes[0] === 0x28 && bytes[1] === 0xb5 && bytes[2] === 0x2f) {
    return unzstd(bytes)
  }
  try {
    return inflateSync(bytes)
  } catch {
    return unzlibSync(bytes)
  }
}

/** The archive: "fig-kiwi", a version, then length-prefixed parts. */
function parts(bytes: Uint8Array) {
  const prelude = String.fromCharCode(...bytes.subarray(0, 8))
  if (prelude !== "fig-kiwi")
    throw new Error(`Not a Figma archive (${prelude})`)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const out: Uint8Array[] = []
  let at = 12
  while (at + 4 <= bytes.length) {
    const size = view.getUint32(at, true)
    at += 4
    out.push(bytes.subarray(at, at + size))
    at += size
  }
  return out
}

/** The layers in a Figma clipboard, or null when it holds none. */
export function decodeFigmaClipboard(html: string) {
  const data = between(html, DATA)
  if (!data) return null
  let fileKey: string | null = null
  try {
    const meta = JSON.parse(atob(between(html, META) ?? ""))
    if (typeof meta?.fileKey === "string") fileKey = meta.fileKey
  } catch {
    // The file key is a nicety; the layers are in the data.
  }
  const [schemaPart, messagePart] = parts(base64(data))
  if (!schemaPart || !messagePart)
    throw new Error("Figma archive is incomplete")
  const schema = compileSchema(decodeBinarySchema(inflate(schemaPart)))
  const message = schema.decodeMessage(inflate(messagePart)) as {
    nodeChanges?: Node[]
    blobs?: { bytes?: Uint8Array }[]
  }
  return {
    fileKey,
    nodes: message.nodeChanges ?? [],
    blobs: (message.blobs ?? []).map((b) => b.bytes ?? new Uint8Array()),
  }
}

/**
 * A vector's path commands as SVG path data, or null. Each command is a
 * byte — 0 close, 1 move, 2 line, 3 quadratic, 4 cubic — then its points as
 * little-endian float32s. The format is Figma's own, so the reading checks
 * itself: unless every byte is accounted for and every number is finite,
 * it's not trusted and the layer keeps its placeholder.
 */
export function pathFromCommands(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const ARGS = [0, 2, 2, 4, 6]
  const LETTER = ["Z", "M", "L", "Q", "C"]
  const out: string[] = []
  let at = 0
  while (at < bytes.length) {
    const cmd = bytes[at++]
    if (cmd > 4) return null
    const n = ARGS[cmd]
    if (at + n * 4 > bytes.length) return null
    const nums: string[] = []
    for (let i = 0; i < n; i++) {
      const v = view.getFloat32(at, true)
      at += 4
      if (!Number.isFinite(v) || Math.abs(v) > 100_000) return null
      nums.push(String(Math.round(v * 100) / 100))
    }
    out.push(LETTER[cmd] + nums.join(" "))
  }
  return out.length && out[0].startsWith("M") ? out.join(" ") : null
}

// --- Values -----------------------------------------------------------------

const px = (n: number) => `${Math.round(n * 100) / 100}px`

type Role = "fill" | "text"
type Raw = Record<string, { value?: string; var?: string }>
// The groups searched first, by what the colour is for: white as a fill is
// the background, white text is text on a solid button.
const ORDER: Record<Role, string[]> = {
  fill: ["ink", "brand", "status", "brandScale"],
  text: ["brand", "ink", "status", "brandScale"],
}
const hexes = (role: Role) => {
  const groups = tokens.color as unknown as Record<string, Raw>
  const keys = [
    ...ORDER[role],
    ...Object.keys(groups).filter((k) => !ORDER[role].includes(k)),
  ]
  const out: [string, number][] = []
  for (const k of keys)
    for (const t of Object.values(groups[k] ?? {}))
      if (t.var && /^#[0-9a-f]{6}$/i.test(t.value ?? ""))
        out.push([t.var, parseInt(t.value!.slice(1), 16)])
  return out
}
const HEX: Record<Role, [string, number][]> = {
  fill: hexes("fill"),
  text: hexes("text"),
}

/** A colour as its design token when one is within a hair of it. */
function color(c: Color, opacity = 1, role: Role = "fill") {
  const r = Math.round(c.r * 255)
  const g = Math.round(c.g * 255)
  const b = Math.round(c.b * 255)
  const a = Math.round((c.a ?? 1) * opacity * 1000) / 1000
  if (a >= 0.999) {
    for (const [cssVar, n] of HEX[role]) {
      const d =
        Math.abs((n >> 16) - r) +
        Math.abs(((n >> 8) & 255) - g) +
        Math.abs((n & 255) - b)
      if (d <= 6) return `var(${cssVar})`
    }
  }
  return a >= 0.999 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${a})`
}

const shown = (p: { visible?: boolean }) => p.visible !== false

function background(paints: Paint[] = []) {
  const layers: string[] = []
  // Figma lists paints bottom to top; CSS backgrounds go top to bottom.
  for (const p of [...paints].reverse()) {
    if (!shown(p)) continue
    const o = p.opacity ?? 1
    if (p.type === "SOLID" && p.color) {
      const c = color(p.color, o)
      layers.push(`linear-gradient(${c}, ${c})`)
    } else if (p.type?.startsWith("GRADIENT") && p.stops?.length) {
      const stops = p.stops
        .map((s) => `${color(s.color, o)} ${Math.round(s.position * 100)}%`)
        .join(", ")
      layers.push(
        p.type === "GRADIENT_LINEAR"
          ? `linear-gradient(180deg, ${stops})`
          : `radial-gradient(${stops})`
      )
    } else if (p.type === "IMAGE") {
      // Images are only referenced on the clipboard: a placeholder.
      layers.push(
        "repeating-linear-gradient(45deg, rgba(127,127,127,.18) 0 8px, rgba(127,127,127,.08) 8px 16px)"
      )
    }
  }
  // A single solid fill is a plain colour, so the panel reads it as one.
  const solid = paints.filter(shown)
  if (layers.length === 1 && solid.length === 1 && solid[0].type === "SOLID") {
    return { "background-color": color(solid[0].color!, solid[0].opacity ?? 1) }
  }
  return layers.length ? { background: layers.join(", ") } : {}
}

function firstSolid(paints: Paint[] = [], role: Role = "fill") {
  const p = [...paints].reverse().find((p) => shown(p) && p.type === "SOLID")
  return p?.color ? color(p.color, p.opacity ?? 1, role) : null
}

/** Radii snap to the token scale when within a pixel. */
function radius(n: number) {
  const hit = RADII.find((r) => Math.abs(parseFloat(r.value) - n) <= 1)
  return hit && hit.value.endsWith("px") ? hit.value : px(n)
}

// A 4px step when within a pixel, so spacing reads as tokens.
const space = (n = 0) =>
  Math.abs(n - Math.round(n / 4) * 4) <= 1 ? px(Math.round(n / 4) * 4) : px(n)

const WEIGHTS: [RegExp, number][] = [
  [/thin|hairline/i, 100],
  [/extra ?light|ultra ?light/i, 200],
  [/light/i, 300],
  [/medium/i, 500],
  [/semi ?bold|demi ?bold/i, 600],
  [/extra ?bold|ultra ?bold/i, 800],
  [/black|heavy/i, 900],
  [/bold/i, 700],
]
const weight = (style = "") =>
  WEIGHTS.find(([re]) => re.test(style))?.[1] ?? 400

const ALIGN: Record<string, string> = {
  MIN: "flex-start",
  CENTER: "center",
  MAX: "flex-end",
  BASELINE: "baseline",
  STRETCH: "stretch",
  SPACE_BETWEEN: "space-between",
  SPACE_EVENLY: "space-between",
}

/** Figma's node type as one of the kinds the Layers panel draws. */
function kindOf(type = "") {
  if (type === "INSTANCE") return "instance"
  if (type === "SYMBOL" || type === "COMPONENT") return "component"
  if (type === "TEXT") return "text"
  if (type === "GROUP") return "group"
  if (type === "ELLIPSE") return "ellipse"
  if (/RECTANGLE/.test(type)) return "rect"
  if (/VECTOR|BOOLEAN|STAR|POLYGON|LINE/.test(type)) return "vector"
  return "frame"
}

const isStack = (n: Node) =>
  n.stackMode === "HORIZONTAL" || n.stackMode === "VERTICAL"
const hugs = (sizing?: string) => !!sizing?.startsWith("RESIZE_TO_FIT")

// --- Tree -------------------------------------------------------------------

/**
 * The copied layers as markup: auto layout as flex, everything else placed
 * as in Figma, text as real text. Returns null when nothing was copied.
 */
export function figmaToHtml(
  {
    fileKey,
    nodes,
    blobs = [],
  }: { fileKey: string | null; nodes: Node[]; blobs?: Uint8Array[] },
  id: string
): FigmaPaste | null {
  const byGuid = new Map(nodes.map((n) => [key(n.guid), n]))
  const kids = new Map<string, Node[]>()
  for (const n of nodes) {
    const p = key(n.parentIndex?.guid)
    if (p) kids.set(p, [...(kids.get(p) ?? []), n])
  }
  for (const list of kids.values()) {
    list.sort((a, b) =>
      (a.parentIndex?.position ?? "") < (b.parentIndex?.position ?? "") ? -1 : 1
    )
  }
  const isPage = (n?: Node) => n?.type === "DOCUMENT" || n?.type === "CANVAS"
  const roots = nodes.filter((n) => {
    if (isPage(n) || n.visible === false) return false
    const parent = byGuid.get(key(n.parentIndex?.guid))
    // Symbols used by copied instances live on an internal page.
    return !parent || (parent.type === "CANVAS" && !parent.internalOnly)
  })
  if (!roots.length) return null

  const name =
    roots.length === 1 ? roots[0].name || "Figma frame" : "Figma selection"
  const file =
    name
      .replace(/[^\w-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "frame"
  const doc = document.implementation.createHTMLDocument("")
  const words: string[] = []
  let count = 0

  const style = (
    el: HTMLElement,
    props: Record<string, string | undefined>
  ) => {
    for (const [k, v] of Object.entries(props))
      if (v) el.style.setProperty(k, v)
  }

  /** A vector layer as an <svg> of its fill and stroke outlines, or null. */
  function vectorSvg(n: Node) {
    const NS = "http://www.w3.org/2000/svg"
    const paths: Element[] = []
    const add = (geometry: Node["fillGeometry"], paint: string | null) => {
      for (const g of geometry ?? []) {
        const bytes =
          g.commandsBlob === undefined ? null : blobs[g.commandsBlob]
        const d = bytes && pathFromCommands(bytes)
        if (!d || !paint) continue
        const p = doc.createElementNS(NS, "path")
        p.setAttribute("d", d)
        p.setAttribute("fill", paint)
        if (g.windingRule === "ODD") p.setAttribute("fill-rule", "evenodd")
        paths.push(p)
      }
    }
    add(n.fillGeometry, firstSolid(n.fillPaints))
    // Figma's stroke geometry is the stroke's own outline: filled, not stroked.
    add(n.strokeGeometry, firstSolid(n.strokePaints))
    if (!paths.length) return null
    const svg = doc.createElementNS(NS, "svg")
    const w = Math.max(1, n.size?.x ?? 1)
    const h = Math.max(1, n.size?.y ?? 1)
    svg.setAttribute("width", "100%")
    svg.setAttribute("height", "100%")
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`)
    svg.setAttribute("overflow", "visible")
    svg.append(...paths)
    return svg
  }

  /**
   * A text layer's words, with any styled runs (a bold word, a link colour)
   * as spans: the layer's own style stays on the element.
   */
  function writeRuns(el: HTMLElement, chars: string, n: Node) {
    const ids = n.textData?.characterStyleIDs ?? []
    const table = new Map(
      (n.textData?.styleOverrideTable ?? []).map((o) => [o.styleID ?? 0, o])
    )
    if (!ids.some((id) => id && table.has(id))) {
      el.textContent = chars
      return
    }
    let i = 0
    while (i < chars.length) {
      const id = ids[i] ?? 0
      let j = i + 1
      while (j < chars.length && (ids[j] ?? 0) === id) j++
      const run = chars.slice(i, j)
      const o = id ? table.get(id) : undefined
      if (!o) el.append(doc.createTextNode(run))
      else {
        const span = doc.createElement("span")
        span.textContent = run
        style(span, {
          color: firstSolid(o.fillPaints, "text") ?? undefined,
          "font-family": o.fontName?.family
            ? `"${o.fontName.family}", sans-serif`
            : undefined,
          "font-weight": o.fontName?.style
            ? String(weight(o.fontName.style))
            : undefined,
          "font-style": /italic/i.test(o.fontName?.style ?? "")
            ? "italic"
            : undefined,
          "font-size": o.fontSize ? px(o.fontSize) : undefined,
          "text-decoration": {
            UNDERLINE: "underline",
            STRIKETHROUGH: "line-through",
          }[o.textDecoration ?? ""],
        })
        el.append(span)
      }
      i = j
    }
  }

  /**
   * One layer. Inside an instance, `path` is the chain of layers from it —
   * by override key, which newer files use, and by guid, which older ones
   * do — and `overrides` the changes keyed by those paths, so instances show
   * their overridden text, fills and visibility. `props` holds the component
   * property values in force (text, visibility, swaps).
   */
  function render(
    base: Node,
    parent: Node | null,
    path: Path,
    overrides: Map<string, Node>,
    props: Map<string, PropValue>
  ): HTMLElement | null {
    const over = path.k
      ? (overrides.get(path.k) ?? overrides.get(path.g))
      : undefined
    const n: Node = { ...base, ...over }
    for (const ref of n.componentPropRefs ?? []) {
      const v = ref.isDeleted ? undefined : props.get(key(ref.defID))
      if (!v) continue
      if (ref.componentPropNodeField === "TEXT_DATA" && v.textValue)
        n.textData = { ...n.textData, ...v.textValue }
      if (ref.componentPropNodeField === "VISIBLE" && v.boolValue !== undefined)
        n.visible = v.boolValue
      if (ref.componentPropNodeField === "OVERRIDDEN_SYMBOL_ID" && v.guidValue)
        n.overriddenSymbolID = v.guidValue
    }
    if (n.visible === false || ++count > MAX_NODES) return null
    const text = n.type === "TEXT"
    const el = doc.createElement(text ? "p" : "div")
    el.setAttribute("data-src", innerSrc(id, `figma/${file}.tsx:${count}:1`))
    el.setAttribute("data-layer", (n.name || n.type || "Layer").slice(0, 60))
    // What the layer is in Figma, for the Layers panel's icons.
    el.setAttribute("data-kind", kindOf(n.type))

    const w = n.size?.x ?? 0
    const h = n.size?.y ?? 0
    const t = n.transform
    const flow =
      !!parent && isStack(parent) && n.stackPositioning !== "ABSOLUTE"
    let fixW = true
    let fixH = true
    style(el, { "box-sizing": "border-box", margin: "0" })

    if (!parent) style(el, { position: "relative" })
    else if (!flow) {
      style(el, {
        position: "absolute",
        left: px(t?.m02 ?? 0),
        top: px(t?.m12 ?? 0),
      })
      // Rotation or flips, around the layer's top-left as in Figma.
      if (
        t &&
        (Math.abs(t.m01) > 1e-3 ||
          Math.abs(t.m00 - 1) > 1e-3 ||
          Math.abs(t.m11 - 1) > 1e-3)
      ) {
        style(el, {
          transform: `matrix(${t.m00}, ${t.m10}, ${t.m01}, ${t.m11}, 0, 0)`,
          "transform-origin": "0 0",
        })
      }
    } else {
      const row = parent.stackMode === "HORIZONTAL"
      style(el, { "flex-shrink": "0", position: "relative" })
      if (n.stackChildPrimaryGrow) {
        style(el, { flex: "1 1 0" })
        if (row) fixW = false
        else fixH = false
      }
      if (n.stackChildAlignSelf === "STRETCH") {
        style(el, { "align-self": "stretch" })
        if (row) fixH = false
        else fixW = false
      }
    }

    if (isStack(n)) {
      const row = n.stackMode === "HORIZONTAL"
      const left = n.stackHorizontalPadding ?? n.stackPadding ?? 0
      const top = n.stackVerticalPadding ?? n.stackPadding ?? 0
      style(el, {
        display: "flex",
        "flex-direction": row ? "row" : "column",
        gap: space(n.stackSpacing),
        "padding-left": space(left),
        "padding-right": space(n.stackPaddingRight ?? left),
        "padding-top": space(top),
        "padding-bottom": space(n.stackPaddingBottom ?? top),
        "justify-content":
          ALIGN[n.stackPrimaryAlignItems ?? n.stackJustify ?? "MIN"],
        "align-items":
          ALIGN[n.stackCounterAlignItems ?? n.stackCounterAlign ?? "MIN"],
      })
      // Hug contents: let the box grow with edits, as in Figma.
      const hugW = hugs(row ? n.stackPrimarySizing : n.stackCounterSizing)
      const hugH = hugs(row ? n.stackCounterSizing : n.stackPrimarySizing)
      if (hugW) fixW = false
      if (hugH) fixH = false
    }
    if (text) {
      if (n.textAutoResize === "WIDTH_AND_HEIGHT") fixW = fixH = false
      if (n.textAutoResize === "HEIGHT") fixH = false
    }
    style(el, {
      width: fixW ? px(w) : undefined,
      height: fixH ? px(h) : undefined,
    })
    if (n.opacity !== undefined && n.opacity < 1)
      style(el, { opacity: String(n.opacity) })

    if (text) {
      const chars = n.textData?.characters ?? ""
      words.push(chars)
      writeRuns(el, chars, n)
      const lh = n.lineHeight
      const ls = n.letterSpacing
      style(el, {
        color: firstSolid(n.fillPaints, "text") ?? undefined,
        "font-family": n.fontName?.family
          ? `"${n.fontName.family}", sans-serif`
          : undefined,
        "font-weight": String(weight(n.fontName?.style)),
        "font-style": /italic/i.test(n.fontName?.style ?? "")
          ? "italic"
          : undefined,
        "font-size": n.fontSize ? px(n.fontSize) : undefined,
        "line-height": !lh
          ? undefined
          : lh.units === "PIXELS"
            ? px(lh.value)
            : lh.units === "PERCENT"
              ? String(Math.round(lh.value) / 100)
              : String(lh.value),
        "letter-spacing":
          !ls || !ls.value
            ? undefined
            : ls.units === "PERCENT"
              ? `${Math.round(ls.value * 10) / 1000}em`
              : px(ls.value),
        "text-align": n.textAlignHorizontal
          ?.toLowerCase()
          .replace("justified", "justify"),
        "text-transform": {
          UPPER: "uppercase",
          LOWER: "lowercase",
          TITLE: "capitalize",
        }[n.textCase ?? ""],
        "text-decoration": {
          UNDERLINE: "underline",
          STRIKETHROUGH: "line-through",
        }[n.textDecoration ?? ""],
        "white-space": "pre-wrap",
      })
      return el
    }

    if (n.type === "LINE") {
      // A line is its stroke: a bar as thick as the stroke, in its colour.
      style(el, {
        height: px(Math.max(1, n.strokeWeight ?? 1)),
        // Lines sit on a shape, like text: white is the on-colour, not the page.
        "background-color": firstSolid(n.strokePaints, "text") ?? undefined,
        "border-radius": "1px",
      })
      return el
    }
    const vector = /VECTOR|BOOLEAN|STAR|POLYGON/.test(n.type ?? "")
    if (vector) {
      // Its outline as SVG when the commands read cleanly (icons, logos).
      const svg = vectorSvg(n)
      if (svg) {
        el.append(svg)
        return el
      }
      // Otherwise a soft box in the layer's colour holds its place.
      const c = firstSolid(n.fillPaints) ?? firstSolid(n.strokePaints)
      style(el, {
        "background-color": c ?? undefined,
        opacity: "0.35",
        "border-radius": "2px",
      })
      return el
    }

    style(el, background(n.fillPaints))
    const stroke = firstSolid(n.strokePaints)
    if (stroke && (n.strokeWeight ?? 0) > 0) {
      style(el, {
        "border-width": px(n.strokeWeight!),
        "border-style": "solid",
        "border-color": stroke,
      })
    }
    if (n.type === "ELLIPSE") style(el, { "border-radius": "50%" })
    else {
      const corners = [
        n.rectangleTopLeftCornerRadius,
        n.rectangleTopRightCornerRadius,
        n.rectangleBottomRightCornerRadius,
        n.rectangleBottomLeftCornerRadius,
      ]
      if (corners.some((c) => c !== undefined && c !== n.cornerRadius)) {
        style(el, {
          "border-radius": corners
            .map((c) => radius(c ?? n.cornerRadius ?? 0))
            .join(" "),
        })
      } else if (n.cornerRadius)
        style(el, { "border-radius": radius(n.cornerRadius) })
    }
    const shadows = (n.effects ?? [])
      .filter((e) => shown(e) && /SHADOW/.test(e.type ?? "") && e.color)
      .map(
        (e) =>
          `${e.type === "INNER_SHADOW" ? "inset " : ""}${px(e.offset?.x ?? 0)} ${px(e.offset?.y ?? 0)} ${px(e.radius ?? 0)} ${px(e.spread ?? 0)} ${color(e.color!)}`
      )
    if (shadows.length) style(el, { "box-shadow": shadows.join(", ") })
    const blur = (n.effects ?? []).find(
      (e) => shown(e) && e.type === "FOREGROUND_BLUR"
    )
    if (blur) style(el, { filter: `blur(${px((blur.radius ?? 0) / 2)})` })
    if (
      /FRAME|INSTANCE|SYMBOL|COMPONENT/.test(n.type ?? "") &&
      !n.frameMaskDisabled
    ) {
      style(el, { overflow: "hidden" })
    }

    // Children: its own, or for an instance, its component's.
    let children = kids.get(key(n.guid)) ?? []
    let childOverrides = overrides
    let childProps = props
    const symbolID = n.overriddenSymbolID ?? n.symbolData?.symbolID
    if (n.type === "INSTANCE" && symbolID) {
      const symbol = byGuid.get(key(symbolID))
      // A swapped instance shows the new component; otherwise its own copy
      // of the layers when the clipboard has one.
      if (n.overriddenSymbolID || !children.length)
        children = kids.get(key(symbolID)) ?? children
      childOverrides = new Map(overrides)
      // Later calls don't replace what's there: an outer instance's
      // overrides beat this one's, and the designer's beat Figma's derived
      // values (layout, resolved text), which only fill in the rest.
      const add = (list: Override[] = []) => {
        for (const o of list) {
          const guids = o.guidPath?.guids?.map(key).join(">")
          if (!guids) continue
          const k = path.k ? `${path.k}>${guids}` : guids
          const fields: Node = { ...o }
          delete (fields as Override).guidPath
          childOverrides.set(k, { ...fields, ...childOverrides.get(k) })
        }
      }
      add(n.symbolData?.symbolOverrides)
      add(n.derivedSymbolData)
      // Property values: the component's defaults, then this instance's
      // assignments; an outer instance's stay on top.
      childProps = new Map(props)
      const assign = (id?: Guid, v?: PropValue) => {
        if (id && v && !childProps.has(key(id))) childProps.set(key(id), v)
      }
      const own = new Map(
        (n.componentPropAssignments ?? []).map((a) => [key(a.defID), a])
      )
      for (const [, a] of own) assign(a.defID, a.value)
      for (const d of symbol?.componentPropDefs ?? [])
        assign(d.id, d.initialValue)
    }
    const inSymbol = n.type === "INSTANCE" || !!path.k
    for (const c of children) {
      const step = (id: string) => (path.k ? `${path.k}>${id}` : id)
      const stepG = (id: string) => (path.g ? `${path.g}>${id}` : id)
      const cPath: Path = inSymbol
        ? { k: step(key(c.overrideKey ?? c.guid)), g: stepG(key(c.guid)) }
        : NO_PATH
      const child = render(c, n, cPath, childOverrides, childProps)
      if (child) el.append(child)
    }
    return el
  }

  let root: HTMLElement | null
  if (roots.length === 1)
    root = render(roots[0], null, NO_PATH, new Map(), new Map())
  else {
    // Several layers: a box around them, each placed where it was.
    const xs = roots.map((r) => r.transform?.m02 ?? 0)
    const ys = roots.map((r) => r.transform?.m12 ?? 0)
    const minX = Math.min(...xs)
    const minY = Math.min(...ys)
    const box = { type: "FRAME", name, frameMaskDisabled: true } as Node
    const maxX = Math.max(...roots.map((r, i) => xs[i] + (r.size?.x ?? 0)))
    const maxY = Math.max(...roots.map((r, i) => ys[i] + (r.size?.y ?? 0)))
    box.size = { x: maxX - minX, y: maxY - minY }
    root = render(box, null, NO_PATH, new Map(), new Map())
    for (const r of roots) {
      const t = r.transform
      const moved = t
        ? { ...r, transform: { ...t, m02: t.m02 - minX, m12: t.m12 - minY } }
        : r
      const child = render(moved, box, NO_PATH, new Map(), new Map())
      if (child) root?.append(child)
    }
  }
  if (!root) return null
  const w = Math.round(
    roots.length === 1 ? (roots[0].size?.x ?? 0) : parseFloat(root.style.width)
  )
  const h = Math.round(
    roots.length === 1 ? (roots[0].size?.y ?? 0) : parseFloat(root.style.height)
  )
  return {
    name: name.slice(0, 80),
    fileKey,
    text: words.join(" ").replace(/\s+/g, " ").trim().slice(0, 280),
    w: Math.min(10_000, Math.max(1, w)),
    h: Math.min(10_000, Math.max(1, h)),
    html: root.outerHTML,
  }
}

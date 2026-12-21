// A layer as an image: a PNG at 1×, 2× or 3×, or an SVG. The browser draws
// it — no library. The element is cloned with every computed style written
// onto it (computed values already have the theme's variables resolved, so
// the clone needs no stylesheet), its pictures and fonts are turned into
// data URLs so nothing external remains, and the lot is wrapped in an SVG's
// foreignObject, which is then drawn on a canvas for the PNG.
//
// The "SVG" is the page's markup inside an SVG: it opens in a browser and
// pastes into Slack or Docs, but design tools won't read it as vectors.

import { ownText } from "./own-text"
import { readCamera } from "./tools-store"

export type ExportResult = {
  blob: Blob
  width: number
  height: number
  scale: number
  /** Pictures that couldn't be fetched, so aren't in the image. */
  skipped: number
}

/** The longest side a PNG may have, in px. */
export const MAX_SIDE = 8192

/** Never drawn: the editor's own marks, and layers that are hidden. */
const SKIP = "[data-edit-ui], [data-canvas-hidden], [data-canvas-aid]"

// ——— Pure parts (tested without a page)

/** A name safe for a file: "Frame 1" → "frame-1". */
export function slug(s: string) {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "export"
  )
}

/** The scale to draw at: as asked, lowered so no side passes `max`. */
export function fitScale(w: number, h: number, scale: number, max = MAX_SIDE) {
  const longest = Math.max(1, w, h)
  return Math.min(scale, Math.floor((max / longest) * 100) / 100)
}

/** The URLs in a CSS value like `url("a.png"), url(b.png)`. */
export function urlsIn(value: string) {
  const out: string[] = []
  for (const m of value.matchAll(
    /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)/g
  )) {
    const url = m[1] ?? m[2] ?? m[3]
    if (url && !url.startsWith("data:")) out.push(url)
  }
  return out
}

const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

/** The page's markup inside an SVG of this size. `html` must be well-formed XML. */
export function svgWrap(html: string, w: number, h: number, css: string) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<foreignObject x="0" y="0" width="100%" height="100%">` +
    `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${w}px;height:${h}px">` +
    (css ? `<style>${escapeXml(css)}</style>` : "") +
    html +
    `</div></foreignObject></svg>`
  )
}

// ——— The page's parts

/** What a layer is called in a file name. */
export function exportName(el: HTMLElement) {
  if (el.hasAttribute("data-canvas-text"))
    return slug(ownText(el).slice(0, 24) || "text")
  return slug(
    el.getAttribute("aria-label") ??
      el.getAttribute("data-layer") ??
      el.tagName.toLowerCase()
  )
}

const dataUrls = new Map<string, string | null>()

/** A URL's file as a data URL, or null when it can't be fetched. */
async function toDataUrl(url: string) {
  if (dataUrls.has(url)) return dataUrls.get(url) ?? null
  let out: string | null = null
  try {
    const blob = await (await fetch(url)).blob()
    out = await new Promise<string>((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result))
      r.onerror = () => reject(r.error)
      r.readAsDataURL(blob)
    })
  } catch {
    out = null
  }
  // Object URLs can be revoked later: don't remember them.
  if (!url.startsWith("blob:")) dataUrls.set(url, out)
  return out
}

const cssOf = (cs: CSSStyleDeclaration) => {
  let css = ""
  for (let i = 0; i < cs.length; i++)
    css += `${cs.item(i)}:${cs.getPropertyValue(cs.item(i))};`
  return css
}

/** Swap each URL in `value` for its data URL; the ones that fail count as skipped. */
async function inlineUrls(value: string, count: { skipped: number }) {
  let out = value
  for (const url of urlsIn(value)) {
    const data = await toDataUrl(new URL(url, location.href).href)
    if (data) out = out.split(url).join(data)
    else {
      count.skipped++
      out = out.replace(/url\([^)]*\)/g, (m) => (m.includes(url) ? "none" : m))
    }
  }
  return out
}

/** The @font-face rules for the families and weights used, with the fonts inline. */
async function fontRules(families: Set<string>, weights: Set<number>) {
  const rules: string[] = []
  for (const sheet of document.styleSheets) {
    let list: CSSRuleList
    try {
      list = sheet.cssRules
    } catch {
      continue // a cross-origin sheet
    }
    for (const rule of list) {
      if (!(rule instanceof CSSFontFaceRule)) continue
      const family = rule.style
        .getPropertyValue("font-family")
        .replace(/["']/g, "")
        .trim()
      if (!families.has(family)) continue
      // Latin only, and only weights that are used: the rest is dead weight.
      const range = rule.style.getPropertyValue("unicode-range")
      if (range && !/U\+0000-00FF/i.test(range)) continue
      const w = rule.style.getPropertyValue("font-weight").match(/\d+/g) ?? [
        "400",
      ]
      const [lo, hi] = [Number(w[0]), Number(w[w.length - 1])]
      if (![...weights].some((x) => x >= lo && x <= hi)) continue
      let text = rule.cssText
      for (const url of urlsIn(rule.style.getPropertyValue("src"))) {
        const data = await toDataUrl(
          new URL(url, sheet.href ?? location.href).href
        )
        if (data) text = text.split(url).join(data)
      }
      rules.push(text)
    }
  }
  return rules
}

/** The element as an SVG string, its size, and how many pictures were left out. */
export async function buildSvg(el: HTMLElement) {
  const camera = readCamera().z || 1
  const rect = el.getBoundingClientRect()
  const w = Math.max(1, Math.round(el.offsetWidth || rect.width / camera))
  const h = Math.max(1, Math.round(el.offsetHeight || rect.height / camera))
  const count = { skipped: 0 }

  const clone = el.cloneNode(true) as HTMLElement
  const from = [el, ...el.querySelectorAll<HTMLElement>("*")]
  const to = [clone, ...clone.querySelectorAll<HTMLElement>("*")]
  const families = new Set<string>()
  const weights = new Set<number>()
  const pseudo: string[] = []
  const gone: Element[] = []

  for (let i = 0; i < from.length; i++) {
    const o = from[i]!
    const c = to[i]!
    const mark = o.closest(SKIP)
    if (mark && el.contains(mark) && mark !== el) {
      if (mark === o) gone.push(c)
      continue
    }
    const cs = getComputedStyle(o)
    c.setAttribute("style", cssOf(cs))
    // The classes are in the styles now.
    c.removeAttribute("class")
    for (const name of cs.fontFamily.split(","))
      families.add(name.replace(/["']/g, "").trim())
    weights.add(Number(cs.fontWeight) || 400)

    // Pictures: <img> and background images, as data URLs.
    if (c instanceof HTMLImageElement) {
      const src = (o as HTMLImageElement).currentSrc || c.src
      const data = src.startsWith("data:") ? src : await toDataUrl(src)
      if (data) c.setAttribute("src", data)
      else {
        c.removeAttribute("src")
        count.skipped++
      }
      c.removeAttribute("srcset")
      c.removeAttribute("loading")
    }
    const bg = cs.backgroundImage
    if (bg && bg !== "none" && urlsIn(bg).length)
      c.style.setProperty("background-image", await inlineUrls(bg, count))

    // Text fields show what's in them.
    if (o instanceof HTMLInputElement) c.setAttribute("value", o.value)
    if (o instanceof HTMLTextAreaElement) c.textContent = o.value

    // ::before and ::after that draw something, as rules on a generated class.
    for (const which of ["::before", "::after"] as const) {
      const ps = getComputedStyle(o, which)
      if (!ps.content || ps.content === "none" || ps.content === "normal")
        continue
      const cls = `ex-${pseudo.length}`
      c.classList.add(cls)
      let css = cssOf(ps)
      const pbg = ps.backgroundImage
      if (pbg && pbg !== "none" && urlsIn(pbg).length)
        css = css.replace(pbg, await inlineUrls(pbg, count))
      pseudo.push(`.${cls}${which}{${css}}`)
    }
    // What the styles don't need: data tags and event or focus attributes.
    for (const attr of [...c.attributes])
      if (/^(on|data-|contenteditable|tabindex|aria-hidden)/.test(attr.name))
        c.removeAttribute(attr.name)
  }
  for (const node of gone) node.remove()

  // The root stands alone, upright, at its own size.
  Object.assign(clone.style, {
    position: "relative",
    left: "0px",
    top: "0px",
    right: "auto",
    bottom: "auto",
    margin: "0px",
    transform: "none",
    rotate: "none",
    translate: "none",
    width: `${w}px`,
    height: `${h}px`,
  })

  const fonts = await fontRules(families, weights)
  const html = new XMLSerializer().serializeToString(clone)
  return {
    svg: svgWrap(html, w, h, [...fonts, ...pseudo].join("\n")),
    width: w,
    height: h,
    skipped: count.skipped,
  }
}

/** The element as an SVG file. */
export async function exportSvg(el: HTMLElement): Promise<ExportResult> {
  const { svg, width, height, skipped } = await buildSvg(el)
  return {
    blob: new Blob([svg], { type: "image/svg+xml" }),
    width,
    height,
    scale: 1,
    skipped,
  }
}

/** The element as a PNG at `scale`× (lowered when that would pass MAX_SIDE). */
export async function exportPng(
  el: HTMLElement,
  scale: 1 | 2 | 3
): Promise<ExportResult> {
  const { svg, width, height, skipped } = await buildSvg(el)
  const s = fitScale(width, height, scale)
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await img.decode()
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(width * s)
  canvas.height = Math.round(height * s)
  canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) =>
        b
          ? resolve(b)
          : reject(new Error("The browser couldn't encode the image.")),
      "image/png"
    )
  )
  return { blob, width: canvas.width, height: canvas.height, scale: s, skipped }
}

// An element of this app as a reference for the canvas: its source line,
// name, words, size and a cleaned, editable snapshot of its markup. Used by
// ⌘C on a card's element (clipboard.ts).

import {
  innerSrc,
  newImportId,
  sanitizeSnapshot,
  type DomImport,
} from "./imports-store"

/**
 * A tagged element as a reference: its source line, name, words, size and
 * snapshot. ⌘C on /canvas makes one of a card's own element
 * (clipboard.ts).
 */
export function pickOf(el: HTMLElement): DomImport {
  const id = newImportId()
  return {
    id,
    at: Date.now(),
    kind: "dom",
    route: location.pathname,
    src: el.getAttribute("data-src") ?? "",
    layer: el.getAttribute("data-layer") ?? el.tagName.toLowerCase(),
    text: (el.innerText ?? "").replace(/\s+/g, " ").trim().slice(0, 280),
    w: Math.round(el.offsetWidth),
    h: Math.round(el.offsetHeight),
    html: snapshot(el, id),
  }
}

/**
 * A copy of the element for the canvas: its markup without ids, its own size
 * and the text styles it inherits pinned on the root, so it reads the same
 * outside the page. Classes stay — the canvas loads the same stylesheet — and
 * so do the source tags, moved under the reference (innerSrc), so the editor
 * can select, restyle and retype each element and export it to its real line.
 */
function snapshot(el: HTMLElement, id: string) {
  const clone = el.cloneNode(true) as HTMLElement
  for (const node of [clone, ...clone.querySelectorAll("*")]) {
    const src = node.getAttribute("data-src")
    if (src) node.setAttribute("data-src", innerSrc(id, src))
    node.removeAttribute("id")
  }
  const cs = getComputedStyle(el)
  const pinned = [
    "color",
    "font-family",
    "font-size",
    "font-weight",
    "line-height",
    "letter-spacing",
  ]
    .map((p) => `${p}: ${cs.getPropertyValue(p)}`)
    .join("; ")
  clone.setAttribute(
    "style",
    `${clone.getAttribute("style") ?? ""}; ${pinned}; width: ${el.offsetWidth}px; height: ${el.offsetHeight}px; margin: 0; box-sizing: border-box`
  )
  return sanitizeSnapshot(clone.outerHTML)
}

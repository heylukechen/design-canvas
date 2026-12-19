// Text editing for the canvas editor. An element's "text" is its own text
// nodes — the ones React rendered from the source line — never its child
// elements, so editing a button's label leaves its icon alone.

export const textNodes = (el: Element) =>
  [...el.childNodes].filter((n): n is Text => n.nodeType === Node.TEXT_NODE)

/** The element's own text, trimmed: "10 of 14 tasks done". */
export const ownText = (el: Element) =>
  textNodes(el)
    .map((n) => n.data)
    .join("")
    .trim()

export const hasOwnText = (el: Element) => ownText(el).length > 0

/**
 * Show `text` in place of the element's own text, keeping React's text nodes
 * (React may update them later): the first non-blank node takes the whole
 * string and the others empty out. Whitespace-only nodes stay.
 */
export function setOwnText(el: Element, text: string) {
  const nodes = textNodes(el).filter((n) => n.data.trim())
  nodes.forEach((n, i) => (n.data = i === 0 ? text : ""))
}

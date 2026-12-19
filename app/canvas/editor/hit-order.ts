// Which of the layers under a point is on top. A layer beats the frame it's
// in (the innermost of a nested chain wins), but two layers that merely
// overlap — a loose rectangle drawn over a frame's child — go by how they're
// painted: stacking (z) first, then which comes later on the page.

const FREE = "data-canvas-free"

/** The root-to-element chain of ancestors, element last. */
const chain = (el: Element) => {
  const out: Element[] = []
  for (let n: Element | null = el; n; n = n.parentElement) out.unshift(n)
  return out
}

/** The z a branch paints at: its own, or its layer's when it's a bare wrapper. */
const zOf = (el: Element) => {
  const own = parseFloat((el as HTMLElement).style.zIndex)
  if (Number.isFinite(own)) return own
  if (el.hasAttribute(FREE) && el.firstElementChild)
    return parseFloat((el.firstElementChild as HTMLElement).style.zIndex) || 1
  return 1
}

/** Positive when `a` paints above `b`. */
function above(a: Element, b: Element) {
  const [pa, pb] = [chain(a), chain(b)]
  let i = 0
  while (i < pa.length && i < pb.length && pa[i] === pb[i]) i++
  const [x, y] = [pa[i], pb[i]]
  if (!x || !y) return 0
  const dz = zOf(x) - zOf(y)
  if (dz) return dz
  return x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING
    ? -1
    : 1
}

/** The layer on top among `hits`, or undefined when there are none. */
export function topmost(hits: HTMLElement[]) {
  // A layer inside another hit is that frame's own: the frame steps aside.
  const inner = hits.filter((h) => !hits.some((o) => o !== h && h.contains(o)))
  return inner.sort((a, b) => above(b, a))[0]
}

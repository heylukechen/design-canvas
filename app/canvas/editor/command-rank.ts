// Searching the quick actions (⌘K): every word you type must match, in the
// command's name or its extra keywords. A match at the start of the name or of
// a word ranks higher; letters in order ("trn" for Turn) still match, last.
// Pure, so it's tested without a page.

export type Searchable = { label: string; words?: string }

const wordStart = (text: string, i: number) =>
  i === 0 || /[\s\-/·]/.test(text.charAt(i - 1))

/** How well one word matches: 0 for none. */
function scoreWord(label: string, words: string, q: string) {
  const at = label.indexOf(q)
  if (at === 0) return 100
  if (at > 0) return wordStart(label, at) ? 70 : 40
  const extra = words.indexOf(q)
  if (extra >= 0) return 30
  // Letters in order, anywhere in the name.
  let from = 0
  for (const ch of q) {
    const i = label.indexOf(ch, from)
    if (i < 0) return 0
    from = i + 1
  }
  return 10
}

/** The score of `query` against a command: 0 when any word fails to match. */
export function score(item: Searchable, query: string) {
  const label = item.label.toLowerCase()
  const words = (item.words ?? "").toLowerCase()
  let total = 0
  for (const q of query.toLowerCase().split(/\s+/).filter(Boolean)) {
    const s = scoreWord(label, words, q)
    if (!s) return 0
    total += s
  }
  return total
}

/**
 * The commands that match, best first; with no query, all of them in their
 * given order. Equal scores keep their order.
 */
export function rank<T extends Searchable>(items: T[], query: string): T[] {
  if (!query.trim()) return items
  return items
    .map((item, i) => ({ item, i, s: score(item, query) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.item)
}

/** A command written out in the search box, rather than picked from the list. */
export type Typed =
  | { kind: "scale"; factor: number }
  | { kind: "opacity"; value: number }

/**
 * "150%", "2x", "scale 0.5x" → scale the selection by that; "opacity 40" or
 * "40% opacity" → set its opacity. Null for anything else.
 */
export function parseTyped(query: string): Typed | null {
  const q = query.trim().toLowerCase()
  const scale = /^(?:scale\s*(?:by|to)?\s*)?(\d+(?:\.\d+)?)\s*(%|x|×)$/.exec(q)
  if (scale) {
    const n = Number(scale[1])
    const factor = scale[2] === "%" ? n / 100 : n
    return factor > 0 && factor <= 50 ? { kind: "scale", factor } : null
  }
  const op =
    /^opacity\s*(\d+(?:\.\d+)?)\s*%?$/.exec(q) ??
    /^(\d+(?:\.\d+)?)\s*%\s*opacity$/.exec(q)
  if (op) {
    const n = Number(op[1])
    return n >= 0 && n <= 100 ? { kind: "opacity", value: n / 100 } : null
  }
  return null
}

// In-place text editing on the canvas: double-click in edit mode.

import { editor } from "./editor-store"
import { isComponentPart } from "./instances"
import { hasOwnText, ownText, textNodes } from "./own-text"

/** Several lines of typing: runs of spaces collapse, the line breaks stay. */
export const tidyLines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/^\n+|\n+$/g, "")

/**
 * Type over an element's own text in place. Enter, Escape or clicking away
 * keeps it, as in Figma (⌘Z takes it back). The DOM goes back to React's
 * nodes afterwards and the new text goes through the editor store, so it
 * can be undone, saved and exported.
 */
export function startTextEdit(el: HTMLElement) {
  // Screen-size copies show the code's text; type on the canvas item itself.
  // A component's own words (a components/ui line) would change every use.
  if (
    !hasOwnText(el) ||
    editor.editing ||
    el.closest("[data-canvas-copy]") ||
    isComponentPart(el)
  ) {
    return false
  }

  // Snapshot what React rendered so it can be put back exactly.
  const children = [...el.childNodes]
  const data = new Map(textNodes(el).map((n) => [n, n.data]))
  const before = ownText(el)
  const prevEditable = el.getAttribute("contenteditable")
  const lockedKids = [...el.children].map(
    (k) => [k, k.getAttribute("contenteditable")] as const
  )

  // Only the element's own text is editable; child elements stay as they are.
  for (const [k] of lockedKids) k.setAttribute("contenteditable", "false")
  el.setAttribute("contenteditable", "plaintext-only")
  // Previews ignore the pointer in edit mode; this one takes it for the caret.
  el.style.setProperty("pointer-events", "auto")
  editor.setEditing(el)
  el.focus()

  const own = textNodes(el).filter((n) => n.data.trim())
  const range = document.createRange()
  range.setStart(own[0]!, 0)
  const last = own[own.length - 1]!
  range.setEnd(last, last.data.length)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)

  // A text made on the canvas can run over several lines (⇧Enter); a card's
  // own text is a line of code and stays one.
  const multiline = el.hasAttribute("data-canvas-text")
  const onKeyDown = (e: KeyboardEvent) => {
    // Shift+Enter is left to the field: it adds the line break.
    if (multiline && e.key === "Enter" && e.shiftKey) return
    if (e.key === "Enter" || e.key === "Escape") {
      e.preventDefault()
      e.stopPropagation()
      el.blur()
    }
  }
  const finish = () => {
    el.removeEventListener("keydown", onKeyDown)
    el.removeEventListener("blur", finish)
    const typed = multiline
      ? tidyLines(ownText(el))
      : ownText(el).replace(/\s+/g, " ")

    // Back to exactly what React rendered, then apply through the store.
    el.replaceChildren(...children)
    for (const [node, value] of data) node.data = value
    if (prevEditable === null) el.removeAttribute("contenteditable")
    else el.setAttribute("contenteditable", prevEditable)
    for (const [k, v] of lockedKids) {
      if (v === null) k.removeAttribute("contenteditable")
      else k.setAttribute("contenteditable", v)
    }
    el.style.removeProperty("pointer-events")
    window.getSelection()?.removeAllRanges()
    editor.setEditing(null)

    if (typed && typed !== before) editor.applyText(el, typed)
  }
  el.addEventListener("keydown", onKeyDown)
  el.addEventListener("blur", finish)
  return true
}

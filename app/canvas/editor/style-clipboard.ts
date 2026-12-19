// Copy and paste properties (⌥⌘C / ⌥⌘V), as in Figma: the look of one
// element — every panel control that applies to it — goes onto others.
// Each control is pasted through applyControl, so it's an ordinary change
// (listed under Changes, exported, undone together as one step).

import { applyControl } from "./apply-control"
import { pickOption } from "./control-pick"
import { CONTROLS, type Control, SPLIT_GROUPS } from "./controls"
import { editor } from "./editor-store"
import { notify } from "./notice"
import { hasOwnText } from "./own-text"

type Entry = { control: Control; id: string }
let copied: Entry[] = []

/** Whether the panel would offer `c` for `el` (as properties-panel.tsx decides). */
function applies(c: Control, el: HTMLElement, cs: CSSStyleDeclaration) {
  if (c.show && !c.show(cs, el)) return false
  // An image's look is its own section; the shared controls it keeps are these.
  if (
    el.hasAttribute("data-canvas-image") &&
    c.section !== "Fill" &&
    c.section !== "Stroke"
  )
    return false
  if (
    c.section === "Text" &&
    !(hasOwnText(el) || el.hasAttribute("data-canvas-text"))
  )
    return false
  return true
}

/** ⌥⌘C: remember the first selected element's look. */
export function copyProperties() {
  const el = editor.live()[0]
  if (!el) return notify("Select something to copy its properties.")
  const cs = getComputedStyle(el)
  // Padding, radius and stroke copy as a whole when their parts agree, and
  // part by part when they don't.
  const split = new Set(
    SPLIT_GROUPS.filter(
      (g) =>
        new Set(
          g.sides.map(
            (n) => CONTROLS.find((c) => c.control === n)!.read(el, cs).custom
          )
        ).size > 1
    ).flatMap((g) => g.sides as readonly string[])
  )
  copied = CONTROLS.flatMap((control) => {
    if (!applies(control, el, cs)) return []
    if (control.sides && control.sides.some((n) => split.has(n))) return []
    if (control.of && !split.has(control.control)) return []
    const id = pickOption(control, el, cs)
    return id ? [{ control, id }] : []
  })
  notify(copied.length ? "Properties copied" : "Nothing to copy on that.")
}

/** ⌥⌘V: put the copied look on everything selected, as one undo step. */
export function pasteProperties() {
  const els = editor.live()
  if (!copied.length) return notify("Copy properties first (⌥⌘C).")
  if (!els.length) return notify("Select something to paste properties onto.")
  editor.batch(() => {
    for (const el of els) {
      const cs = getComputedStyle(el)
      for (const { control, id } of copied)
        if (applies(control, el, cs)) applyControl(control, id, [el])
    }
  })
}

export const hasCopiedProperties = () => copied.length > 0

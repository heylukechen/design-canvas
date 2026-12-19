// Putting a panel control's pick on elements: the panel, copy / paste
// properties and the 0–9 opacity keys all go through here, so each makes the
// same change record (from → to, undo, export).

import {
  CONTROLS,
  type Control,
  changeName,
  describe,
  optionLabel,
} from "./controls"
import { pickOption } from "./control-pick"
import { editor, srcOf } from "./editor-store"

/**
 * Apply option `id` of `c` to `els` (the selection when omitted), as one
 * undo step.
 *
 * Some controls set the same properties as others (Padding X and Padding
 * left, Radius and a corner, a text style and its line height), and the
 * saved edits are replayed in order — so a pick first clears the edits it
 * would otherwise fight with. When a combined control gives way to one of its
 * sides, the other sides keep the values they showed.
 */
export function applyControl(c: Control, id: string, els?: HTMLElement[]) {
  const targets = els ?? editor.live()
  editor.batch(() => {
    for (const el of firstPerSource(targets)) clearRivals(c, el)
    editor.apply(
      c.css(id),
      {
        control: c.control,
        label: changeName(c),
        from: (target) => describe(c, c.read(target, getComputedStyle(target))),
        to: optionLabel(c, id),
      },
      els
    )
  })
}

const byName = (name: string) => CONTROLS.find((x) => x.control === name)

/** One element for each source line: an edit reaches all that share one. */
function firstPerSource(els: HTMLElement[]) {
  const seen = new Set<string>()
  return els.filter((el) => {
    const src = srcOf(el)
    if (seen.has(src)) return false
    seen.add(src)
    return true
  })
}

export function clearRivals(c: Control, el: HTMLElement) {
  const src = srcOf(el)
  const saved = (name: string) =>
    editor.changes().find((r) => r.src === src && r.control === name)
  // Picking a combined control or a text style clears what it replaces.
  for (const name of [...(c.sides ?? []), ...(c.overrides ?? [])]) {
    const record = saved(name)
    if (record) editor.revert(record)
  }
  // Picking a side clears the combined control; the other sides it covered
  // keep their values.
  if (c.of) {
    const combined = byName(c.of)
    const record = combined && saved(combined.control)
    if (combined && record) {
      const cs = getComputedStyle(el)
      const kept = (combined.sides ?? [])
        .filter((name) => name !== c.control)
        .flatMap((name) => {
          const side = byName(name)
          const value = side && pickOption(side, el, cs)
          return side && value ? [{ side, value }] : []
        })
      editor.revert(record)
      for (const { side, value } of kept)
        editor.apply(
          side.css(value),
          {
            control: side.control,
            label: changeName(side),
            from: () => "",
            to: optionLabel(side, value),
          },
          [el]
        )
    }
  }
}

const percent = (v: number) => `${Math.round(v * 100)}%`

/** Set opacity (0–1) on `els`; an image keeps its own control, as its panel reads it. */
export function setOpacity(value: number, els: HTMLElement[] = editor.live()) {
  const control = CONTROLS.find((c) => c.control === "opacity")!
  const [images, others] = [
    els.filter((el) => el.hasAttribute("data-canvas-image")),
    els.filter((el) => !el.hasAttribute("data-canvas-image")),
  ]
  editor.batch(() => {
    if (others.length)
      editor.apply(
        { opacity: String(value) },
        {
          control: control.control,
          label: changeName(control),
          from: (el) => percent(Number(getComputedStyle(el).opacity)),
          to: percent(value),
        },
        others
      )
    if (images.length)
      editor.apply(
        { opacity: String(value) },
        {
          control: "img-opacity",
          label: "Image opacity",
          from: (el) => percent(Number(getComputedStyle(el).opacity)),
          to: percent(value),
        },
        images
      )
  })
}

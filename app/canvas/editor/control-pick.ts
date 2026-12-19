// What option a control has on an element now, as an id applyControl can
// put on another: its token, or a custom value the control allows. Used by
// copy and paste properties and when a combined control gives way to its
// sides (apply-control.ts).

import { type Control, customId, validCustom } from "./controls"

/** A computed colour as #rrggbb, when it's opaque. */
function hexOf(value: string) {
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(value)
  if (!m || (m[4] !== undefined && Number(m[4]) !== 1)) return null
  return `#${[m[1], m[2], m[3]]
    .map((n) => Number(n).toString(16).padStart(2, "0"))
    .join("")}`
}

/** The option a control has on `el` now: its token, or a custom value that's allowed. */
export function pickOption(
  c: Control,
  el: HTMLElement,
  cs: CSSStyleDeclaration
) {
  const reading = c.read(el, cs)
  if (reading.id) return reading.id
  if (c.custom === "color") {
    const hex = hexOf(reading.custom)
    return hex && validCustom("color", hex) ? customId(hex) : null
  }
  if (c.custom === "length") {
    const n = String(Math.round(parseFloat(reading.custom) * 100) / 100)
    return validCustom("length", n) ? customId(n) : null
  }
  if (c.custom === "type") {
    const m = /^([\d.]+)px \/ (\d+)$/.exec(reading.custom)
    const v = m && `${m[1]}/${m[2]}`
    return v && validCustom("type", v) ? customId(v) : null
  }
  return null
}

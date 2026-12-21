// Components a card's code uses (a <Badge> in a preview, say) are edited
// through their props, the way components placed from Assets are: no free
// style overrides on them, and nothing at all on a component's insides (lines
// in components/ui), which would change every use of it.
//
// A component's props are read off React's own tree, which dev builds keep
// on each DOM node. A changed prop is previewed by rendering the component
// again, once with its props and once with the change, and copying onto the
// page only the attributes that differ (its classes, data-variant, disabled).

import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

export type PropValue = string | boolean
type Attrs = Record<string, string>
type Fiber = {
  type: unknown
  memoizedProps: Record<string, unknown> | null
  return: Fiber | null
}

/** A line of the app's code, not a canvas-made element or a snapshot's. */
const isCodeSrc = (src: string) =>
  /\.tsx:\d+:\d+$/.test(src) && !src.startsWith("canvas-")

/** A component a card's code uses: the JSX tag at its line is capitalised. */
export function isInstance(el: Element) {
  return (
    isCodeSrc(el.getAttribute("data-src") ?? "") &&
    /^[A-Z]/.test(el.getAttribute("data-layer") ?? "")
  )
}

/** Inside a component: an element written in a components/ui file. */
export function isComponentPart(el: Element) {
  const src = el.getAttribute("data-src") ?? ""
  return isCodeSrc(src) && /(^|\/)components\/ui\//.test(src)
}

/** Whether a panel control may set its CSS on an element. */
export const styleAllowed = (el: Element, control: string) =>
  !isComponentPart(el) && (!isInstance(el) || control === "opacity")

function fiberOf(el: Element): Fiber | null {
  const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"))
  return key ? ((el as unknown as Record<string, Fiber>)[key] ?? null) : null
}

/**
 * The component call at an element's line, with the props the code gives
 * it: of the components between the element and the element around it
 * (Radix puts providers there), the outermost given the same data-src.
 */
export function callOf(el: Element) {
  const src = el.getAttribute("data-src")
  let call: Fiber | null = null
  for (
    let f = fiberOf(el)?.return ?? null;
    f && typeof f.type !== "string";
    f = f.return
  )
    if (f.memoizedProps?.["data-src"] === src) call = f
  return call?.memoizedProps
    ? { type: call.type, props: call.memoizedProps }
    : null
}

/** A prop's value in the code, when it's one the panel can show. */
export function codeValue(props: Record<string, unknown>, name: string) {
  const v = props[name]
  return typeof v === "string" || typeof v === "boolean" ? v : undefined
}

/** Props worth showing for a component the canvas has no options for. */
export function shownProps(props: Record<string, unknown>) {
  return Object.entries(props)
    .filter(
      ([name, v]) =>
        !["children", "className", "style", "ref", "key"].includes(name) &&
        !/^(data-|aria-|on[A-Z])/.test(name) &&
        ["string", "number", "boolean"].includes(typeof v)
    )
    .map(([name, v]) => [name, String(v)] as const)
}

/**
 * The attributes to set (a value) or take off (null) to turn one render of
 * an element into another. Its inline style, id and source tags are left.
 */
export function attrChanges(from: Attrs, to: Attrs) {
  const out: Record<string, string | null> = {}
  for (const name of new Set([...Object.keys(from), ...Object.keys(to)])) {
    if (["style", "id", "data-src", "data-layer"].includes(name)) continue
    if (from[name] !== to[name]) out[name] = to[name] ?? null
  }
  return out
}

function rootAttrs(type: unknown, props: Record<string, unknown>) {
  try {
    const html = renderToStaticMarkup(
      React.createElement(type as React.ElementType, props)
    )
    const t = document.createElement("template")
    t.innerHTML = html
    const root = t.content.firstElementChild
    if (!root) return null
    return Object.fromEntries(
      [...root.attributes].map((a) => [a.name, a.value])
    )
  } catch {
    // It needs a provider or a browser API to render: no preview.
    return null
  }
}

/** What each element's preview changed, to put back. */
const changed = new WeakMap<HTMLElement, Map<string, string | null>>()

/**
 * Show a component with these props in place of the code's: none puts the
 * element back as it rendered. False when it can't be previewed.
 */
export function previewProps(
  el: HTMLElement,
  overrides: Record<string, PropValue>
) {
  const was = changed.get(el)
  if (was) {
    for (const [name, v] of was)
      if (v === null) el.removeAttribute(name)
      else el.setAttribute(name, v)
    changed.delete(el)
  }
  if (!Object.keys(overrides).length) return true
  const call = callOf(el)
  const before = call && rootAttrs(call.type, call.props)
  const after = call && rootAttrs(call.type, { ...call.props, ...overrides })
  if (!before || !after) return false
  const saved = new Map<string, string | null>()
  for (const [name, v] of Object.entries(attrChanges(before, after))) {
    saved.set(name, el.getAttribute(name))
    if (v === null) el.removeAttribute(name)
    else el.setAttribute(name, v)
  }
  if (saved.size) changed.set(el, saved)
  return true
}

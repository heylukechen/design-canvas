// Pointer and wheel helpers for the canvas host: what counts as a control
// inside a preview (so a press there isn't a pan), and whether a nested
// scroll area can still scroll (so the wheel scrolls it rather than panning).

export function isInteractive(el: Element | null) {
  if (!(el instanceof HTMLElement)) return false
  return (
    el.isContentEditable ||
    el.matches(
      "input, textarea, select, button, a[href], summary, [role=button], [role=menuitem], [role=tab], [role=checkbox], [role=switch], [role=option], [role=slider], [role=textbox], [role=combobox]"
    )
  )
}

/** Whether something between `target` and `stop` can scroll in this direction. */
export function canScroll(
  target: EventTarget | null,
  stop: HTMLElement,
  dx: number,
  dy: number
) {
  let el = target instanceof Element ? target : null
  while (el && el !== stop) {
    if (el instanceof HTMLElement) {
      const s = getComputedStyle(el)
      if (
        dy !== 0 &&
        /(auto|scroll)/.test(s.overflowY) &&
        el.scrollHeight > el.clientHeight
      ) {
        if (
          dy < 0
            ? el.scrollTop > 0
            : el.scrollTop + el.clientHeight < el.scrollHeight - 1
        )
          return true
      }
      if (
        dx !== 0 &&
        /(auto|scroll)/.test(s.overflowX) &&
        el.scrollWidth > el.clientWidth
      ) {
        if (
          dx < 0
            ? el.scrollLeft > 0
            : el.scrollLeft + el.clientWidth < el.scrollWidth - 1
        )
          return true
      }
    }
    el = el.parentElement
  }
  return false
}

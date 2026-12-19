// A card's own elements are drawn by the card's code, so they have no
// position to drag (move.ts moves canvas-made elements only). A press that
// pulls on one used to do nothing; this answers it, one of three ways (the
// choice is `tools.cardDrag`, in Quick actions):
//
//   notice  say why, once, and where to go instead;
//   lift    lift a copy out for the drag to carry, as ⌥-drag does;
//   hint    while the pointer is down, show what to do beside it and light
//           up the card's own move handle.
//
// A click, a press let go before it moves, stays a plain select.

import { entityOf } from "./entities"
import { notify } from "./notice"
import { tools } from "./tools-store"

/** Screen px the pointer moves before it counts as a drag, not a click. */
const PULL_PX = 4

const WHY =
  "This element comes from the card's code, so it can't move. ⌥-drag lifts out a copy to arrange, or drag the card by its handle."

const HINT =
  "From the card's code. ⌥-drag copies it; drag the card's handle to move the whole card."

/** Whether `el` is part of a card's own render, not something made here. */
export const isCardElement = (el: HTMLElement) =>
  !!el.closest("[data-canvas-item]") &&
  !el.closest("[data-canvas-locked]") &&
  !entityOf(el)

/** The highlight the hint variant puts on the card's move handle. */
const LIT = ["ring-2", "ring-ring", "ring-offset-2", "ring-offset-background"]

/**
 * Answer a press on card element `el` that can't move. `lift` starts the
 * copy-and-carry drag from the same press; it runs only in the lift variant,
 * and only once the pointer has pulled.
 */
export function startCardDrag(
  el: HTMLElement,
  press: { clientX: number; clientY: number },
  lift: () => void
) {
  if (!isCardElement(el)) return
  const variant = tools.cardDrag
  let pulled = false
  let chip: HTMLElement | null = null
  let handle: Element | null = null
  const body = document.body
  const cursor = body.style.cursor

  const end = () => {
    window.removeEventListener("pointermove", move)
    window.removeEventListener("pointerup", end)
    window.removeEventListener("pointercancel", end)
    chip?.remove()
    handle?.classList.remove(...LIT)
    body.style.cursor = cursor
  }

  const showHint = () => {
    chip = document.createElement("div")
    chip.setAttribute("role", "status")
    chip.className =
      "type-small pointer-events-none fixed z-[60] max-w-xs rounded-lg bg-foreground px-3 py-2 text-background shadow-lg"
    chip.textContent = HINT
    body.appendChild(chip)
    handle =
      el.closest("[data-canvas-item]")?.querySelector("[data-canvas-handle]") ??
      null
    handle?.classList.add(...LIT)
    body.style.cursor = "not-allowed"
  }

  function move(ev: PointerEvent) {
    if (!pulled) {
      if (
        Math.hypot(ev.clientX - press.clientX, ev.clientY - press.clientY) <
        PULL_PX
      )
        return
      pulled = true
      if (variant === "notice") {
        notify(WHY)
        return end()
      }
      if (variant === "lift") {
        end()
        lift()
        return
      }
      showHint()
    }
    if (chip) {
      // Beside the pointer, kept on screen.
      const { width, height } = chip.getBoundingClientRect()
      const left = Math.min(ev.clientX + 14, window.innerWidth - width - 8)
      const top = Math.min(ev.clientY + 14, window.innerHeight - height - 8)
      chip.style.left = `${Math.max(8, left)}px`
      chip.style.top = `${Math.max(8, top)}px`
    }
  }

  window.addEventListener("pointermove", move)
  window.addEventListener("pointerup", end)
  window.addEventListener("pointercancel", end)
}

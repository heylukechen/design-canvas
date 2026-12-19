// The maths of reordering layers (arrange.ts moves them, left-panel.tsx
// drags them): where the moved layers sit in a top-to-bottom list.

/**
 * `ids` is a container's layers, top first. The `moving` layers come out of
 * wherever they are and go in together, in the order given, just above
 * `beforeId` — or at the bottom when that's null or isn't in the list.
 */
export function restackPlan(
  ids: string[],
  moving: string[],
  beforeId: string | null
): string[] {
  const rest = ids.filter((id) => !moving.includes(id))
  const at = beforeId === null ? -1 : rest.indexOf(beforeId)
  const i = at < 0 ? rest.length : at
  return [...rest.slice(0, i), ...moving, ...rest.slice(i)]
}

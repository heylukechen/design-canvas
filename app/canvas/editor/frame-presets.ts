// Frame sizes to start from, as Figma's frame presets (the widths match the
// Screen sizes view).

export type FramePreset = { id: string; label: string; w: number; h: number }

export const FRAME_PRESETS: FramePreset[] = [
  { id: "phone", label: "Phone", w: 390, h: 844 },
  { id: "phone-s", label: "Phone S", w: 320, h: 568 },
  { id: "tablet", label: "Tablet", w: 768, h: 1024 },
  { id: "desktop", label: "Desktop", w: 1440, h: 900 },
  { id: "modal", label: "Modal", w: 560, h: 640 },
]

/** The preset a size is, or undefined for any other. */
export const presetOf = (w: number, h: number) =>
  FRAME_PRESETS.find((p) => p.w === Math.round(w) && p.h === Math.round(h))

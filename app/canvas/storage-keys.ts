// Where /canvas keeps things in this browser. Every key is
// design-canvas:<name>; change BASE (pages-store.ts) to lift the canvas
// into another app. What a page keeps — the layout, edits, placed elements
// and notes — is under the page's own prefix (page 1's is the plain one);
// the tool state and the pages list are shared. canvas-file.ts saves and
// opens the current page's keys as one file.

import { BASE, currentPageId, prefixFor } from "./pages-store"

const PREFIX = prefixFor(currentPageId())

export const CANVAS_KEYS = {
  layout: `${PREFIX}layout`,
  tools: `${BASE}tools`,
  /** Quick actions the viewer ran last (a per-viewer convenience). */
  quick: `${BASE}quick`,
  edits: `${PREFIX}edits`,
  /** Edits made on a page outside the canvas (editor.restore("page")). */
  pageEdits: `${BASE}page-edits`,
  texts: `${PREFIX}texts`,
  shapes: `${PREFIX}shapes`,
  images: `${PREFIX}images`,
  imports: `${PREFIX}imports`,
  components: `${PREFIX}components`,
  annotations: `${PREFIX}annotations`,
} as const

/** A Figma paste's raw clipboard, kept so a newer reader can rebuild it. */
export const figmaRawKey = (id: string) => `${PREFIX}figma-raw:${id}`

/** IndexedDB database and store for image files. */
export const IMAGE_DB = { name: "design-canvas", store: "images" }


// The app's *.canvas.tsx files. Empty as written: at build time
// tooling/find-cards.cjs replaces this whole module with an import of each
// file it finds. cards.tsx turns them into cards.

export type FoundFile = {
  /** From the file's path (tooling/find-cards.cjs). */
  id: string
  file: string
  /** Exported names, in the order the file writes them. */
  order: string[]
  module: Record<string, unknown>
}

export const FOUND: FoundFile[] = []

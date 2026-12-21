import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

// The /canvas editor's logic: stores, validators, the Figma reader, undo.
// Runs in Node with a stub browser (app/canvas/test-setup.ts).
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["app/canvas/**/*.test.ts", "bin/**/*.test.ts"],
    setupFiles: ["app/canvas/test-setup.ts"],
  },
})

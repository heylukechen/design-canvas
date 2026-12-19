// A stand-in browser for the canvas tests: localStorage in memory and
// window events as no-ops, so the stores load and save as in the page.
// Nothing here renders; DOM-dependent code isn't under test.

const memory = new Map<string, string>()

const storage = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, String(v)),
  removeItem: (k: string) => void memory.delete(k),
  clear: () => memory.clear(),
  key: (i: number) => [...memory.keys()][i] ?? null,
  get length() {
    return memory.size
  },
}

Object.assign(globalThis, {
  window: Object.assign(globalThis, {
    localStorage: storage,
    addEventListener: () => {},
    removeEventListener: () => {},
  }),
  localStorage: storage,
})

export {}

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A Next.js 16 / React 19 / Tailwind v4 app whose only real route is `/canvas` (`app/page.tsx` redirects there): a pan-and-zoom board of live React components with a Figma-like editor on top. Designers edit in the browser; **nothing writes to source by itself**. Their edits are exported as a Markdown change list, keyed by source line, which a coding agent applies to the code.

`app/canvas/README.md` is the detailed guide: the file map, how placed elements, pages, storage and auto layout work, shortcuts and known limits. Read it before working in `app/canvas/editor/`. Keep it in step when behaviour changes.

## Commands

Package manager is pnpm (Node 20+).

- `pnpm dev`: dev server at http://localhost:3000/canvas (Turbopack). Only dev mode enables Changes → Save.
- `pnpm build`: production build. It leaves out the editor and the source tags (`/canvas` is read-only); `NEXT_PUBLIC_CANVAS_EDITOR=1 pnpm build` keeps them.
- `pnpm demo`: the public demo as static files in `out/`, editor on (`DEMO=1` in `next.config.ts`; `DEMO_BASE_PATH` for a subfolder). `.github/workflows/demo.yml` publishes it to GitHub Pages. Its cards are `components/examples/` and the example card.
- `pnpm test`: Vitest, `vitest run --config vitest.canvas.config.ts`.
- `pnpm test app/canvas/editor/spacing.test.ts`: run one file. Add `-t "<name>"` to run one test.
- `pnpm typecheck`: runs `tsc --noEmit`.
- `pnpm lint`: ESLint with Next's core-web-vitals and TypeScript configs.
- `node bin/design-canvas.mjs <init|update|remove> <app folder> [--dry-run]`: the installer, which puts the canvas into another Next.js app (see README, "Add it to your app").

Tests only match `app/canvas/**/*.test.ts` and `bin/**/*.test.ts`. They run in Node with no DOM. `app/canvas/test-setup.ts` stubs `window` and an in-memory `localStorage`, so stores, validators, the Figma decoder, undo and geometry maths can be tested. Rendering and DOM-dependent code can't.

Formatting follows `.prettierrc`: no semicolons, double quotes, `es5` trailing commas, 80 columns. There is no format script. The `@/*` path alias points at the repo root.

## Architecture: the edit pipeline

1. **Source tagging at build time.** `app/canvas/tooling/source-tag-loader.cjs` is a CommonJS Turbopack loader, wired by `withDesignCanvas` (`app/canvas/tooling/with-design-canvas.cjs`, used in `next.config.ts`) in `next dev` only. It inserts `data-src="path:line:col" data-layer="<Tag>"` after every JSX tag name and changes nothing else, so source maps stay valid. It tags `app/canvas/previews/` plus everything under `app/` and `components/` **except** `app/canvas/**` and `app/api/**`, so the editor's own UI is never editable content. The tag is inserted first, so a later `{...props}` spread overrides it, and a component like `<Button>` reports its call site.
2. **Editor state lives outside React** (`editor/editor-store.ts`), so selecting and editing never re-render the previews. A style edit is set as an inline style on **every** element sharing that `data-src`, because one source line renders them all. Text edits are the exception: they target a single element by its index among the line's elements.
3. **Change records** (`ChangeRecord`: src, control, from → to, CSS) drive undo/redo, the Changes panel, persistence and export (`editor/export.ts`).
4. **Token-only values.** Controls (`editor/controls.ts`) only offer options from `app/canvas/tokens.json` and the app's own Tailwind `@theme` (merged in `editor/tokens.ts`). Its values must match the CSS variables: fallbacks in `app/canvas/canvas.css`, overridden by the app's own `app/globals.css`. Change them together. `canvas.css` may only add names (never redefine Tailwind's defaults such as the radius scale), because a host app imports it globally.
5. **Persistence is browser-only.** localStorage holds the records, and IndexedDB `design-canvas/images` holds image files. `editor/edits-storage.ts` validates against an allowlist (`PROPS`, `VALUE`). If a new control sets a CSS property missing there, its edits are **silently dropped on reload**.
6. **Export / Save.** Changes → Copy produces the Markdown. In `next dev`, Changes → Save POSTs to `app/api/canvas-changes/`, which writes `canvas-changes/<timestamp>.md` (gitignored). Every API route must start with `refuseUnlessLocalDev` (`app/api/canvas-local-only.ts`): it returns 404 outside development and 403 for requests that aren't from this machine.

If you're asked to apply a `canvas-changes/*.md` file or a pasted change list, follow the `apply-canvas-changes` skill (`.claude/skills/`). It first runs `app/canvas/tooling/check-changes.mjs` to find lines that moved since the save, then makes each change with the design-system classes and tokens, not raw values. Keep the skill, the checker and `export.ts`'s `Source:` line format in step.

## Cross-cutting rules

- **Storage keys**: all keys come from `app/canvas/storage-keys.ts`, built from `BASE` and the current page prefix in `app/canvas/pages-store.ts` (page 1 uses the plain `design-canvas:` prefix, other pages use `design-canvas:p:<id>:`). Keys are computed once at load, and switching pages reloads the app. Never hard-code a key.
- **Placed elements** (canvas-made text, shapes/frames/groups/sections, images, references, library components) are `PlacedStore`s (`editor/placed-store.ts`). Each renders with a made-up src `canvas-<kind>/<id>.tsx:1:1` and a `data-canvas-<kind>` marker, so the editor treats them like code elements. A new kind has to be registered in about a dozen places. Grep for `data-canvas-component` and `components-store` and follow the checklist in `app/canvas/README.md` ("Add a placed-element kind").
- **Build-time modules**: `app/canvas/found-cards.ts`, `app-theme.ts` and `app-components.ts` are empty placeholders. Loaders in `app/canvas/tooling/` (`find-cards.cjs`, `read-theme.cjs`, `read-components.cjs`) replace them, in dev and in builds, with what they read from the app. Don't fill them in by hand; tests see them empty. In this repo `read-components.cjs` does nothing, because `components/ui/` is already the library: test it in an app the installer set up. Changing `with-design-canvas.cjs` needs a dev-server restart.
- **Cards** come from any `*.canvas.tsx` file (each exported component is one) and from `CANVAS_ITEMS` (`app/canvas/registry.tsx`, components in `app/canvas/previews/`). Read them as `CARDS` from `app/canvas/cards.tsx`. They render mock data only, in the browser only. A card's `id` is permanent: saved layouts key on it, so never reuse a removed card's id.
- **Library components** (`app/canvas/library.tsx`, rendered from `components/ui/`) may declare only props and variants that exist in the component's source. An entry's `instance` names its component and which of its props are real props at a call site: those become the panel's fields for that component in a card's code. A component in a card's code gets props only, never style controls, and a `components/ui/` line gets nothing (`editor/instances.ts`). `components/ui/` holds only stock shadcn/ui components (style `radix-nova`, see `components.json`): don't customize them or add non-shadcn components there.
- **Editor UI** is stock shadcn/ui from `components/ui/` in neutral theme colours, never brand tokens. One the canvas draws inside the world needs `{...UNTAGGED}` (`app/canvas/boundary.tsx`), or it becomes an editable layer.
- **Commands**: a new command goes in `buildCommands` (`editor/quick-actions.tsx`). Its shortcut must match `editor/shortcuts.tsx` and the shortcuts list in `app/canvas/README.md`.
- **The installer** (`bin/design-canvas.mjs`) copies `app/canvas/**` (not tests), the `app/api/canvas-*` routes, and whatever `components/ui/*` and `lib/utils` they import into the host's `<app>/canvas/ui/`, rewriting every `@/` import to a relative path. It also copies the skill to the host's `.claude/skills/`, with `app/canvas/` paths made the host's. `.gitignore` here ignores `.claude/*` except `skills/`. So code under `app/canvas/` and `app/api/` may import with `@/` only from `components/ui/`, `lib/utils` and `app/`; anything else makes the installer refuse. It must stay dependency-free (Node built-ins only), and a new package the canvas imports goes in its `DEPS` list. Test a change on a throwaway app: `init --dry-run`, `init`, `next build`, then `remove --yes` should leave the app as it was.
- **Strict host apps**: the canvas compiles inside the host's own type check. That is why this repo turns on `noUncheckedIndexedAccess` (T3-style apps do), and why the `.cjs` tooling files carry JSDoc types (those apps also type-check `.cjs` with `checkJs`). Keep both clean, or the host's `next build` fails.
- Chrome is the target browser. Image export uses SVG `foreignObject`, which Safari supports only in part.

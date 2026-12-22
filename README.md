# Design Canvas

A pan-and-zoom canvas of **live React components** with a Figma-like editor on top, for a Next.js app.

Designers change real components in the browser: restyle them with design tokens, retype text, draw frames, shapes and text, place shadcn/ui components, group and arrange, and paste frames from Figma. Every change is recorded against the **source line** it came from and exported as a Markdown change list, which a coding agent (or a developer) applies to the code.

Nothing on the canvas writes to your code by itself. The export is the hand-off.

## What's in it

- **Canvas**: pan, zoom, fit, pages, rulers and guides, layout grids, X-ray, measuring, screen-size previews, light and dark themes.
- **Editor**: select any element of a card, change it with token-only controls (colour, type, spacing, radius, shadow, layout), retype text in place, undo and redo.
- **Made on the canvas**: text, rectangles, ellipses, lines, frames, groups, sections, images, auto layout, constraints, snapping, smart spacing, align and distribute, a Scale tool.
- **Components**: an Assets tab places your app's own `components/ui` components (stock shadcn/ui ones where it has none) with editable props, and can swap one for another.
- **From Figma**: paste a frame copied in Figma (decoded from the clipboard) or a Figma link.
- **Export**: a Markdown change list per source line; a layer as PNG or SVG; a page as one `.json` file to hand to someone else.
- **Quick actions** (⌘K) for every command, and a shortcuts sheet (`?`).

## Run it

Needs Node 20 or later and [pnpm](https://pnpm.io).

```bash
pnpm install
```

```bash
pnpm dev
```

Open <http://localhost:3000>. The canvas is at `/canvas`, with one example card on it.

| Command | What it does |
| --- | --- |
| `pnpm dev` | The app, with Changes → Save writing into `canvas-changes/` |
| `pnpm build` | A production build |
| `pnpm test` | The editor's logic tests (stores, validators, the Figma reader, undo, snapping) |
| `pnpm typecheck` | TypeScript |
| `pnpm lint` | ESLint |

## Add it to your app

The canvas can live inside an existing Next.js app (Next 16 or later, React 19, Tailwind CSS v4, the App Router). From that app's folder:

```bash
node path/to/design-canvas/bin/design-canvas.mjs init --dry-run
```

```bash
node path/to/design-canvas/bin/design-canvas.mjs init
```

The dry run lists every change and makes none. `init` then adds:

- **`app/canvas/`** (or `src/app/canvas/`): the canvas, with its own copies of the shadcn/ui components it uses in `canvas/ui/`. Your `components/` and `lib/` aren't touched, and the canvas needs no path alias.
- **The dev-only Save route**: `app/api/canvas-changes/` and `app/api/canvas-local-only.ts`.
- **The `/apply-canvas-changes` command for Claude Code**: `.claude/skills/apply-canvas-changes/`. Commit it so your whole team has the command; if your `.gitignore` leaves out `.claude/`, `init` says how to let it through.
- **Four small edits**: `@import "./canvas/canvas.css"` in your global stylesheet, `withDesignCanvas(…)` round your Next config's export, `suppressHydrationWarning` on your root layout's `<html>` (the theme switch sets its class), and `/canvas-changes/` in `.gitignore`.
- **The packages it imports** that your app doesn't have yet, installed with your package manager (`--skip-install` prints the command instead).

Run your dev server and open `/canvas`. It finds your cards, tokens and components by itself: see [Make it yours](#make-it-yours).

| Command | What it does |
| --- | --- |
| `init` | Adds the canvas. |
| `update` | Brings the canvas up to this repo's version. Your cards (`previews/`, `registry.tsx`) and `tokens.json` stay as they are. Restart the dev server after it. |
| `remove --yes` | Takes it all out and undoes the edits. Without `--yes` it lists what would go. The packages stay; it names them. |

A manifest, `app/canvas/.design-canvas.json`, records what was added, so commit it with the rest.

## How it works

1. In `next dev`, a Turbopack loader (`app/canvas/tooling/source-tag-loader.cjs`, wired by `withDesignCanvas` in `next.config.ts`) tags every JSX element with `data-src="file:line:col"`.
2. A click on the canvas selects the deepest tagged element under the pointer.
3. A panel control turns a token pick into CSS, sets it on every element from that source line, and stores a change record.
4. Records are kept in the browser (localStorage; images in IndexedDB) and put back on load.
5. **Changes → Copy** gives the Markdown change list: one section per source line, plus what was made on the canvas. In dev, **Save** writes it to `canvas-changes/`.
6. In Claude Code, **`/apply-canvas-changes`** applies the newest saved list, or a file you name, or one you paste. It first runs `app/canvas/tooling/check-changes.mjs`, which finds lines that have moved since the save. Then it makes each edit with your design-system classes, runs your type check and lint, and moves the list to `canvas-changes/applied/`.

[`app/canvas/README.md`](app/canvas/README.md) is the full guide: where every file lives, how placed elements, pages and storage work, the shortcuts and the known limits.

## Make it yours

- **Your cards.** Put a `<name>.canvas.tsx` file next to any component. Each component it exports becomes a card, with nothing to register:

  ```tsx
  // components/pricing-table.canvas.tsx
  import { PricingTable } from "./pricing-table"

  export default function Card() {
    return <PricingTable plans={[{ name: "Starter", price: 12 }]} />
  }

  export function Empty() {
    return <PricingTable plans={[]} />
  }
  ```

  Use mock data: a card runs in the browser, without your app's providers or server code. To set a size, add `export const card = { name: "Pricing", width: 480 }`.
- **Your tokens.** The editor offers the colours, type sizes, radii, shadows and spacing step in your stylesheet's Tailwind `@theme`. To choose the list yourself, edit `app/canvas/tokens.json` and change its `$meta.name`: it then stays, and your theme's tokens are added to it. `app/canvas/canvas.css` gives the shipped tokens fallback values; any you set in `:root` and `.dark` win.
- **Your components.** Assets reads `components/ui/` (or `src/components/ui/`), with props and `cva` variants taken from the source. For other folders, pass `{ components: ["src/design-system"] }` as `withDesignCanvas`'s second argument. A component made of several parts, or one that needs data, isn't listed: write a card for it.
- **Your app.** See [Add it to your app](#add-it-to-your-app). Your own components get source tags when they live under `app/` or `components/`; for other folders, pass `{ include: /(^|\/)src\/ui\// }` as `withDesignCanvas`'s second argument. `BASE` in `app/canvas/pages-store.ts` is the storage prefix.

## Good to know

- Built for Chrome. Image export uses SVG `foreignObject`, which Safari supports only in part.
- A canvas lives in one browser. Use View → Download this page to share one.
- The canvas's panels use your app's colour tokens, so they follow your palette. If your app has no dark theme, the canvas starts light.
- The source tags need Turbopack, Next's default bundler; `next dev --webpack` gets none.
- The editor and the source tags are dev-only: `next build` leaves both out (so your app's pages ship no `data-src` attributes) and `/canvas` is a read-only board. `NEXT_PUBLIC_CANVAS_EDITOR=1` keeps them in a build; `=0` turns them off in dev too.

## Built with

[Next.js](https://nextjs.org), [React](https://react.dev), [Tailwind CSS](https://tailwindcss.com), [Radix UI](https://www.radix-ui.com), [lucide](https://lucide.dev), and [shadcn/ui](https://ui.shadcn.com) components. The Figma clipboard reader uses [kiwi-schema](https://github.com/evanw/kiwi), [fflate](https://github.com/101arrowz/fflate) and [fzstd](https://github.com/101arrowz/fzstd).

## License

[MIT](LICENSE)

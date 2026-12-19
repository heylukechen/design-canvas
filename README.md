# Design Canvas

A pan-and-zoom canvas of **live React components** with a Figma-like editor on top, for a Next.js app.

Designers change real components in the browser: restyle them with design tokens, retype text, draw frames, shapes and text, place shadcn/ui components, group and arrange, and paste frames from Figma. Every change is recorded against the **source line** it came from and exported as a Markdown change list, which a coding agent (or a developer) applies to the code.

Nothing on the canvas writes to your code by itself. The export is the hand-off.

## What's in it

- **Canvas**: pan, zoom, fit, pages, rulers and guides, layout grids, X-ray, measuring, screen-size previews, light and dark themes.
- **Editor**: select any element of a card, change it with token-only controls (colour, type, spacing, radius, shadow, layout), retype text in place, undo and redo.
- **Made on the canvas**: text, rectangles, ellipses, lines, frames, groups, sections, images, auto layout, constraints, snapping, smart spacing, align and distribute, a Scale tool.
- **shadcn/ui components**: an Assets tab places stock shadcn/ui components with editable props, and can swap one for another.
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

## How it works

1. A Turbopack loader (`app/canvas/tooling/source-tag-loader.cjs`, wired in `next.config.ts`) tags every JSX element with `data-src="file:line:col"`.
2. A click on the canvas selects the deepest tagged element under the pointer.
3. A panel control turns a token pick into CSS, sets it on every element from that source line, and stores a change record.
4. Records are kept in the browser (localStorage; images in IndexedDB) and put back on load.
5. **Changes → Copy** gives the Markdown change list: one section per source line, plus what was made on the canvas.

[`app/canvas/README.md`](app/canvas/README.md) is the full guide: where every file lives, how placed elements, pages and storage work, the shortcuts and the known limits.

## Make it yours

- **Your cards.** Write a component in `app/canvas/previews/` with mock data and list it in `CANVAS_ITEMS` (`app/canvas/registry.tsx`).
- **Your tokens.** The editor only offers what `public/design-tokens/tokens.json` lists. Change it together with the values in `app/globals.css`. The default theme is a neutral shadcn-style set with a blue brand scale.
- **Your components.** `app/canvas/library.tsx` lists what the Assets tab can place: add an entry per component, with its props and how it renders and is written as JSX. The ones here are stock shadcn/ui components in `components/ui/`.
- **Your app.** To put the canvas in an existing Next.js app, copy `app/canvas/`, the loader rule from `next.config.ts`, and the token file; `BASE` in `app/canvas/pages-store.ts` is the storage prefix.

## Good to know

- Built for Chrome. Image export uses SVG `foreignObject`, which Safari supports only in part.
- A canvas lives in one browser. Use View → Download this page to share one.
- `NEXT_PUBLIC_CANVAS_EDITOR=0` at build time leaves the editor and the source tags out.

## Built with

[Next.js](https://nextjs.org), [React](https://react.dev), [Tailwind CSS](https://tailwindcss.com), [Radix UI](https://www.radix-ui.com), [lucide](https://lucide.dev), and [shadcn/ui](https://ui.shadcn.com) components. The Figma clipboard reader uses [kiwi-schema](https://github.com/evanw/kiwi), [fflate](https://github.com/101arrowz/fflate) and [fzstd](https://github.com/101arrowz/fzstd).

## License

[MIT](LICENSE)

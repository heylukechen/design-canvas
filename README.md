![Design Canvas: edit your real React components like you would in Figma](docs/banner.png)

# Design Canvas

A Figma-like canvas for the React components you already have. Change colours, spacing, type and text in the browser, then hand the changes to an AI agent, which writes them into your code.

**[Try the live demo](https://heylukechen.github.io/design-canvas/)**: nothing to install, and your edits stay in your browser.

## How it works

1. **Open `/canvas`** in your app. Your components are laid out on a board you can pan and zoom.
2. **Click and edit.** The controls offer your own design tokens, so changes stay on-system.
3. **Press Save** (or Copy) in the Changes tab. You get a Markdown list that names the file and line of every edit.
4. **Ask your AI agent to apply it.** It edits the real source, and you review the diff as usual.

The canvas never writes to your source code by itself.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/canvas-dark.png">
  <img alt="The canvas: layers on the left, live components in the middle, the selected element's properties on the right" src="docs/canvas-light.png">
</picture>

## Add it to your app with AI

You need a Next.js 16 app with the App Router, React 19 and Tailwind CSS v4. Commit your work first, open your app in Claude Code, Cursor or another coding agent, and paste this:

```text
Add Design Canvas to this Next.js app.

1. Check that the app uses Next.js 16 or later with the App Router, React 19
   and Tailwind CSS v4. If it doesn't, stop and tell me.
2. Clone https://github.com/heylukechen/design-canvas into a temporary folder
   outside this project. Read its README.md.
3. From this app's folder, run:
   node <clone>/bin/design-canvas.mjs init --dry-run
   Show me what it would change and wait for my OK.
4. Run the same command without --dry-run. If it asks for an edit by hand,
   make it.
5. Pick 3 to 5 of this app's components that look good on their own. Beside
   each, add a <name>.canvas.tsx file that renders it with mock data, as the
   README's "Add your components" section shows. Don't change the components.
6. Run the type check and a production build, and fix anything the canvas
   caused.
7. Start the dev server, open /canvas, check that every card renders, and tell
   me the address.
```

### Apply your edits

After pressing Save on the canvas:

- **Claude Code**: run `/apply-canvas-changes`. The installer adds this command.
- **Any other agent**: say "Follow `.claude/skills/apply-canvas-changes/SKILL.md` to apply the newest file in `canvas-changes/`."

## Add it by hand

Clone this repo, then run these from your app's folder. The first lists every change and makes none.

```bash
node path/to/design-canvas/bin/design-canvas.mjs init --dry-run
```

```bash
node path/to/design-canvas/bin/design-canvas.mjs init
```

`init` adds:

- **`app/canvas/`** (or `src/app/canvas/`): the canvas, with its own copies of the shadcn/ui components it uses in `canvas/ui/`. Your `components/` and `lib/` aren't touched, and the canvas needs no path alias.
- **The dev-only Save route**: `app/api/canvas-changes/` and `app/api/canvas-local-only.ts`.
- **The `/apply-canvas-changes` command for Claude Code**: `.claude/skills/apply-canvas-changes/`. Commit it so your whole team has the command; if your `.gitignore` leaves out `.claude/`, `init` says how to let it through.
- **Four small edits**: `@import "./canvas/canvas.css"` in your global stylesheet, `withDesignCanvas(…)` round your Next config's export, `suppressHydrationWarning` on your root layout's `<html>` (the theme switch sets its class), and `/canvas-changes/` in `.gitignore`.
- **The packages it imports** that your app doesn't have yet, installed with your package manager (`--skip-install` prints the command instead).

Run your dev server and open `/canvas`.

| Command | What it does |
| --- | --- |
| `init` | Adds the canvas. |
| `update` | Brings the canvas up to this repo's version. Your cards (`previews/`, `registry.tsx`) and `tokens.json` stay as they are. Restart the dev server after it. |
| `remove --yes` | Takes it all out and undoes the edits. Without `--yes` it lists what would go. The packages stay; it names them. |

A manifest, `app/canvas/.design-canvas.json`, records what was added, so commit it with the rest.

## Add your components

Put a `<name>.canvas.tsx` file next to any component. Each component it exports becomes a card, with nothing to register:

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

The canvas also picks up:

- **Your tokens.** The editor offers the colours, type sizes, radii, shadows and spacing step in your stylesheet's Tailwind `@theme`. To choose the list yourself, edit `app/canvas/tokens.json` and change its `$meta.name`: it then stays, and your theme's tokens are added to it. `app/canvas/canvas.css` gives the shipped tokens fallback values; any you set in `:root` and `.dark` win.
- **Your components.** Assets reads `components/ui/` (or `src/components/ui/`), with props and `cva` variants taken from the source. For other folders, pass `{ components: ["src/design-system"] }` as `withDesignCanvas`'s second argument. A component made of several parts, or one that needs data, isn't listed: write a card for it.
- **Your source lines.** Components under `app/` or `components/` can be traced to their code. For other folders, pass `{ include: /(^|\/)src\/ui\// }` as the same argument.

## What's in it

- **Canvas**: pan, zoom, fit, pages, rulers and guides, layout grids, X-ray, measuring, screen-size previews, light and dark themes.
- **Editor**: select any element of a card, change it with token-only controls (colour, type, spacing, radius, shadow, layout), retype text in place, undo and redo.
- **Made on the canvas**: text, rectangles, ellipses, lines, frames, groups, sections, images, auto layout, constraints, snapping, smart spacing, align and distribute, a Scale tool.
- **Components**: an Assets tab places your app's own `components/ui` components (stock shadcn/ui ones where it has none) with editable props, and can swap one for another.
- **From Figma**: paste a frame copied in Figma (decoded from the clipboard) or a Figma link.
- **Export**: a Markdown change list per source line; a layer as PNG or SVG; a page as one `.json` file to hand to someone else.
- **Quick actions** (⌘K) for every command, and a shortcuts sheet (`?`).

## Run this repo

Needs Node 20 or later and [pnpm](https://pnpm.io).

```bash
pnpm install
```

```bash
pnpm dev
```

Open <http://localhost:3000/canvas>.

| Command | What it does |
| --- | --- |
| `pnpm dev` | The canvas, with Changes → Save writing into `canvas-changes/` |
| `pnpm demo` | The live demo, as static files in `out/` (editor on, no Save) |
| `pnpm build` | A production build, where the canvas is read-only |
| `pnpm test` | The editor's logic tests |
| `pnpm typecheck` | TypeScript |
| `pnpm lint` | ESLint |

[`app/canvas/README.md`](app/canvas/README.md) is the full guide: how the editor works, where every file lives, the shortcuts and the known limits.

**Publishing the demo from a fork:** in the repo's Settings → Pages, set Source to GitHub Actions. Each push to `main` then publishes it (`.github/workflows/demo.yml`).

## Good to know

- Built for Chrome. Image export uses SVG `foreignObject`, which Safari supports only in part.
- A canvas lives in one browser. Use View → Download this page to share one.
- The canvas's panels use your app's colour tokens, so they follow your palette. If your app has no dark theme, the canvas starts light.
- The source tags need Turbopack, Next's default bundler; `next dev --webpack` gets none.
- The editor and the source tags are dev-only: `next build` leaves both out (so your app's pages ship no `data-src` attributes) and `/canvas` is a read-only board. `NEXT_PUBLIC_CANVAS_EDITOR=1` keeps them in a build; `=0` turns them off in dev too.

## Built with

[Next.js](https://nextjs.org), [React](https://react.dev), [Tailwind CSS](https://tailwindcss.com), [Radix UI](https://www.radix-ui.com), [lucide](https://lucide.dev), and [shadcn/ui](https://ui.shadcn.com) components. The Figma clipboard reader uses [kiwi-schema](https://github.com/evanw/kiwi), [fflate](https://github.com/101arrowz/fflate) and [fzstd](https://github.com/101arrowz/fzstd).

This is an independent project, not affiliated with or endorsed by Figma.

## License

[MIT](LICENSE)

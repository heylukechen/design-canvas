# /canvas — design canvas and editor

A pan-and-zoom board of live React card previews, with a Figma-like editor on top. Designers change cards in the browser: they restyle with design tokens, retype text, add shapes, text and images, group and arrange, and bring in elements from other pages or Figma. Every change is recorded and exported as a Markdown change list. A coding agent such as Claude (or a developer) applies that list to the source.

Nothing on the canvas writes to the code by itself. The export is the hand-off.

## Where things live

| Path | What it is |
| --- | --- |
| `page.tsx` | The route: `CanvasHost` plus the editor (loaded lazily). `layout.tsx` gives it a next-themes provider for the light and dark switch (it steps aside if the app already has one). |
| `canvas.css` | The canvas's layer of the theme, imported once by the app's global stylesheet: shadcn/ui's state variants, the colour and `type-*` tokens the editor names, and fallback values for them in `:where()`, so the app's own values win. |
| `tokens.json` | The tokens the editor offers (colours, type, radius), with the app's own from `app-theme.ts`. Keep it in step with the CSS values. |
| `app-theme.ts` | **The app's own tokens.** Empty as written; `tooling/read-theme.cjs` fills it at build time from the Tailwind `@theme` of the app's stylesheet. `editor/tokens.ts` merges the two. |
| `canvas-host.tsx` | Camera (pan, zoom, fit) and gestures. No editing. With it: `canvas-item.tsx` (a card's frame, copyable name and move handle), `canvas-controls.tsx` (the camera bar; the zoom level opens the zoom menu), `gestures.ts` (scroll and control checks), `camera.ts` (what the host and the editor share: the camera, the editor's insets, what a plain drag means, and the camera moves the editor asks for). |
| `cards.tsx` | **Every card**: `registry.tsx`'s, then those from the app's `*.canvas.tsx` files. `found-cards.ts` holds the files (empty as written; `tooling/find-cards.cjs` fills it at build time) and `place-cards.ts` gives new cards a free spot. |
| `registry.tsx` | Cards listed by hand. Each entry has an `id`, `name`, `render`, position and size. |
| `previews/` | The card components the registry renders, with mock data only. |
| `boundary.tsx` | Shows a card's or component's error in its own place, so the rest of the canvas carries on. |
| `layout-store.ts` | Saved camera and card positions (per page). |
| `pages-store.ts` | The pages of the canvas, and the prefix each keeps its storage keys under. `use-canvas-items.ts` gives the cards a page shows. |
| `library.tsx` | The components the Assets tab can place: id, name, group, import path, props and how each renders and is written as JSX. `STOCK` is the shadcn/ui set; `withApp` adapts it to the app's own components and adds the rest of them. |
| `app-components.ts` | **The app's own components.** Empty as written; `tooling/read-components.cjs` fills it at build time from `components/ui`, and points `library.tsx` at the app's files in place of the copies in `ui/`. |
| `storage-keys.ts` | Every localStorage key and the image database name, in one place. |
| `tooling/check-changes.mjs` | Run before a change list is applied (`/apply-canvas-changes` does it): says for each source line whether its JSX tag is still there, where it moved, or that it's gone, and lists each file's edits bottom-up. Node built-ins only. |
| `tooling/source-tag-loader.cjs` | Turbopack loader that tags every JSX element with `data-src="file:line:col"` and `data-layer="<Tag>"`. Wired by `tooling/with-design-canvas.cjs`, the Next config wrapper: in `next dev` only, unless `NEXT_PUBLIC_CANVAS_EDITOR=1`. |
| `ui/` | Only in an app the installer (`bin/design-canvas.mjs` in the design-canvas repo) put the canvas in: its own copies of the shadcn/ui components it uses, and `cn`. In the design-canvas repo itself they're `components/ui/` and `lib/utils.ts`. |
| `editor/` | Everything else. See below. |

### `editor/`

| Area | Files |
| --- | --- |
| Shell | `canvas-editor.tsx` (input: select, drag, keys, copy and paste, right-click; the selection outlines and size badge), `canvas-tools.tsx` (bottom tool bar, top View bar), `shortcuts.tsx` (the shortcuts sheet, `?`), `quick-actions.tsx` with `command-rank.ts` (⌘K / ⌘/ search for every command), `screen-sizes.tsx`, `tools-store.ts` (tool, mode, panels, rulers, camera read-out) |
| Selecting, moving, resizing | `marquee.tsx` (drag on the empty canvas to select), `move.ts` (drag the selection, arrow-key nudge, landing in a frame or card), `snap.ts` with `snap-guides.tsx` (snapping and its guide lines), `handles.tsx` with `resize.ts` (resize handles, line ends, constraints) and `multi-resize.tsx` (a box round several elements or a group), `align.ts` with `align-row.tsx` (align, distribute, Tidy up), `spacing.ts` (smart spacing while dragging and Tidy up's maths), `scale.tsx` with `scale-fields.ts` (the Scale tool), `style-clipboard.ts` (copy and paste properties), `apply-control.ts` (a control's pick onto elements, the opacity keys, clearing edits that fight) with `control-pick.ts`, `hit-order.ts` (which overlapping layer a click picks), `frame-titles.tsx` (a frame's name above it), `entities.ts` (a canvas-made element: its store, element and record) |
| Edits | `editor-store.ts` (selection, change records, undo and redo, restore and reapply), `edits-storage.ts` (saved records, validated), `controls.ts` (the panel's controls and their CSS), `tokens.ts` (options from `tokens.json` and the app's theme), `export.ts` (Markdown change list), `placed-history.ts` (undo for placed elements), `instances.ts` with `instance-section.tsx` (props-only editing of components in a card's code) |
| Panels | `left-panel.tsx` (Layers — one list: canvas-made layers in stacking order (top first), then the cards; drag a layer to restack it or move it into a frame or card; rename, lock, hide); `pages-view.tsx` (Pages), `assets-view.tsx` (Assets: the library); `properties-panel.tsx` (panel shell and Properties) with `position-size.tsx`, `placed-extras.tsx` (rotation, constraints, frame, auto layout and component sections, frame presets), `image-section.tsx`, `changes-view.tsx` (Changes, Copy, Save) and `panel-fields.tsx` (token picker, custom values, number fields). `tooltips.tsx` shows any editor control's `title` quickly, with a shortcut in brackets set apart: "Undo (⌘Z)" |
| Placed elements | `placed-store.ts` (shared store base, `trackPointer`), `texts-store.ts` with `canvas-texts.tsx`, `shapes-store.ts` with `canvas-shapes.tsx`, `images-store.ts` with `canvas-images.tsx`, `imports-store.ts` with `canvas-imports.tsx`, `components-store.ts` with `canvas-components.tsx` (library components) |
| Nesting and arranging | `nest.ts` (parent, order, z, hidden and locked fields, plus shared validators), `nesting.ts` (render into a frame, card or the canvas; reapply edits on mount), `auto-layout.ts` (auto layout CSS), `stack.ts` (reordering), `frame-presets.ts`, `arrange.ts` with `arrange-menu.tsx` (group, frame, auto layout, stacking, select all, lock and hide, right-click menu), `clipboard.ts` (⌘C / ⌘V / ⌘D / ⌥-drag) |
| Bringing things in | `snapshot.ts` (element to reference), `figma-paste.ts` (decodes a Figma ⌘C) |
| View tools | `measure.tsx` (⌥ distances), `rulers.tsx` (rulers and guides), `annotations.tsx` with `annotations-store.ts` (Annotate mode) |
| Exporting | `export-image.ts` (a layer as PNG or SVG), `export-actions.ts` (download, copy, notices), `export-section.tsx` (the panel's Export section) |
| Sharing | `canvas-file.ts` (View → Download this page / Open canvas file into this page…) |
| Small helpers | `text-edit.ts` (type over text in place), `own-text.ts`, `notice.tsx` (short notices above the tool bar), `use-frame-value.ts` (one shared animation-frame loop for overlays that follow the page) |

## How an edit flows

1. **Tag.** The loader puts `data-src="app/canvas/previews/example-card.tsx:62:10"` on each element, so every element on screen knows its source line.
2. **Select.** A click on the canvas hits the deepest tagged element under the pointer (`hitElement` in `canvas-editor.tsx`). Previews don't take pointer input while editing, so hover styles don't skew what the panel reads. A drag that starts on the empty canvas draws a selection box (`marquee.tsx`).
3. **Change.** A panel control (`controls.ts`) turns a token pick into CSS. `editor.apply` sets it as an inline style on **every** element with that `data-src` (the same source line renders them all) and stores a **change record**: src, control, from and to, and the CSS.
4. **Save.** Records go to localStorage (`edits-storage.ts`), which only accepts known properties and token-shaped values. On load, `editor.restore()` puts them back. Placed elements that mount later get theirs from `usePlacedLayer` (`nesting.ts`).
5. **Export.** Changes → Copy (or Save in dev) produces Markdown: one section per source line, plus sections for new texts, shapes and images, references and notes.
   - Each `Source:` line carries the JSX tag at that line (the record's `layer`, from `data-layer`). With it, `tooling/check-changes.mjs` can tell whether the code still has that tag there.
   - In Claude Code, `/apply-canvas-changes` (`.claude/skills/apply-canvas-changes/SKILL.md`) applies a list: it checks the lines, makes the edits with design-system classes, type-checks, and moves the list to `canvas-changes/applied/`. Any other coding agent can be given the Markdown to apply.

## Placed elements

Text, shapes (rectangle, ellipse, line, frame, group), images and references are **made on the canvas**. They aren't in the code yet.

- Each kind is a `PlacedStore` (`placed-store.ts`). That's a validated list under one localStorage key, with `add`, `update`, `move` and `remove`. `add` refuses, with a notice, when the store is full, and a failed save says so.
- **Undo:** every saved change to a placed store becomes one step on the editor's undo stack (`placed-history.ts`). Style and text undo entries name their element by source line and position, not by node, so they still reach an element that has remounted (grouped, pasted). A step is a snapshot of all four lists plus the edits on placed elements, taken before and after. Changes made in one go, like a group or a paste, are one step. A deleted image keeps its file until the next visit, so undo can bring it back.
- Each renders as a tagged element with a made-up source line, so the editor treats it like a card's element:

  | Kind | `data-src` | Marker attribute | Limit |
  | --- | --- | --- | --- |
  | Text | `canvas-text/<id>.tsx:1:1` | `data-canvas-text` | 200 |
  | Shape, frame, group | `canvas-shape/<id>.tsx:1:1` | `data-canvas-shape`, `data-kind` | 300 |
  | Image | `canvas-image/<id>.tsx:1:1` | `data-canvas-image` | 100 |
  | Reference | `canvas-import/<id>.tsx:1:1` (inside it: `canvas-import/<id>/<original src>`) | `data-canvas-import` | 30 |
  | Component | `canvas-component/<id>.tsx:1:1` | `data-canvas-component` | 200 |

- **Where it sits:** on a card (`item`), loose on the canvas (`item: null`, wrapped in `[data-canvas-free]`), or inside a frame or group (`parent`, see `nest.ts`). Inside an auto-layout frame it's in the flow (`order`); otherwise at `x`/`y`. `z` sets its stacking.
- **Where it lands:** something drawn, placed, dropped or **dragged** over a frame goes into that frame (the innermost one), as in Figma (`dropTarget` in `nesting.ts`); dragged out again, it goes onto the card under the pointer or loose on the canvas (`land` in `move.ts`). Groups aren't drawn into. Inside an auto-layout frame, dragging an element reorders the stack instead of moving it (`reorderByDrag` in `arrange.ts`); dragged far enough outside the frame it leaves it and the drag carries on as a move, and a layer dropped into one goes where the pointer is among the layers there (`land` in `move.ts`).
- **Auto layout:** a frame with auto layout (⇧A) has its own panel section — direction, gap, padding X / Y, align, justify, wrap, and Hug / Fixed for each side — saved as `auto` on the shape (`AutoLayout` in `shapes-store.ts`; old frames with only direction, gap and padding still load). Its CSS is `autoStyle` in `auto-layout.ts`. A layer in the flow can fill the width / height the layout gives it (`fillX` / `fillY`, Figma's Fill container: `flowChildStyle`) or leave the flow (`abs`, "Ignore auto layout": it keeps its place on screen and is placed by x / y). The generic Layout controls are hidden on such a frame, and the first change in its section clears any made before.
- **Layers order:** the list is the stacking order — highest `z` first, then the later-made — and inside an auto layout its flow order. Dragging a row (`moveLayers`, `restackPlan` in `stack.ts`) puts the layer above, below or inside the row it's dropped on, keeping it where it is on screen, and rewrites `z` (or `order`) for the whole container so the list and the canvas agree. One undo step.
- **Moving:** the whole selection moves together (`move.ts`). Edges and centres snap to other canvas-made elements, the cards' frames, the elements of the card it's on and ruler guides, with a line showing what was caught; ⌃ or ⌘ held turns snapping off and Shift keeps the move on one axis. Snapping works in canvas units, so a pan or zoom mid-drag changes nothing.
- **Hidden and locked:** set from Layers, the right-click menu or ⇧⌘H / ⇧⌘L. A hidden layer stays in the page (so Layers lists it) under `[data-canvas-hidden]`; a locked one carries `[data-canvas-locked]`, which `hitElement`, the marquee and the movers skip. Both can still be selected from Layers.
- **Rotation, constraints, clip and grids:** any layer but a line can be turned (`rot`, from the panel; a turned layer has no handles — size it from the panel). A layer in a plain frame has constraints (`pin`: left / right / both / centre / scale on each axis); resizing the frame — by its handles, the panel, a preset or a multi-resize — moves and sizes its layers as they say (`constrain` in `resize.ts`, `pinKids` in `arrange.ts`). A frame can clip what sticks out (`clip`) and show a column grid (`grid`; ⇧G hides all grids, and elements snap to the column edges).
- **Padding, stroke and radius** can be set per side or corner (the toggle beside each; padding on an auto layout frame too: `pt` / `pr` / `pb` / `pl`). The combined control and its sides set the same properties, so a pick on one clears the other's saved edit first (`applyControl`), and the sides it covered keep their values. A text style likewise clears an earlier line height or letter spacing.
- **Min and max size** (`minW` / `maxW` / `minH` / `maxH`, 0 for none) on an auto layout frame and on a layer that fills; **Gap → Auto** is Justify → Space between.
- **Fill image:** a rectangle, ellipse or frame can have a picture over its fill colour (`fillImage`: file id, name, Cover or Contain). The file lives with the image files, and the clean-up of unused files keeps these (`imageIdsOf`); Download page and Save carry them. A file dropped on the selected shape fills it.
- **Turning:** any layer but a line turns (`rot`) from the panel's ° field or the handle above it (⇧ snaps to 15°). Its resize handles turn with it and resize along its own axes (`resizeTurned`).
- **Text:** a text made on the canvas can run over several lines (⇧Enter while typing; Enter finishes) and be a bulleted or numbered list (`list`; the markers are measured from where each line starts, so the words stay one plain text node). A card's own text stays one line.
- **Library components:** placed from the Assets tab (⇧I; click, or drag onto the canvas, or ⌘K → Add …), each a real shadcn/ui component with props the panel changes (`components-store.ts`; undo is the store's). **Swap component** in the panel (a popover of the library drawn live, each with the props this one would keep; or ⌘K → Swap with …) turns it into another library entry in place — same spot, layer name and order — keeping the props both have (same name, or label / title; same kind; a choice only if the new one has that option) and the new entry's defaults for the rest (`swapProps` in `library.tsx`, `swapComponent`). One undo step. A placed component is always picked whole, never its insides (they're the library's, and Layers doesn't list them); it's live in Preview (E). The export lists each as JSX with its import.
- **Components in a card's code** (a `<Badge>` in a preview, a diamond in Layers) are edited by their props too, not with style controls (`instances.ts`, `instance-section.tsx`). Opacity and typing over their text still work.
  - **Library components:** the panel offers the props the library entry lists under `instance` (its component, and which of its props it takes at a call site). A change is a record with `prop` and no CSS, exported as `prop: variant="secondary"` on that line.
  - **How it reads and previews props:** the code's props are read from React's tree, which dev builds keep on each DOM node. A preview renders the component again with the new prop (`renderToStaticMarkup`) and copies over only the attributes that change: its classes, `data-variant`, `disabled`. A change to the markup inside the component doesn't preview.
  - **Other components** (icons, the app's own) show their plain props read-only; a note asks for anything else.
  - **A component's insides** (an element written in a `components/ui/` file) can't be restyled or retyped: that would change every use. `editor.apply` refuses style edits on both, so no command gets round it. Not here: turning a frame into your own reusable component with instances that update, variants defined on the canvas, overriding an instance's inner styles.
- **Sections** (⇧S, or right-click → Section selection): a frame with `section: true` — a titled area that organises the canvas. It sits behind everything (z 0), draws a lighter fill than the canvas, has a larger title (`frame-titles.tsx`), and is always top-level: dragging one over a frame (or section) lands it on the canvas or card (`dropTarget` skips frames for a section), dragging it into a frame in Layers, or wrapping it in a group, frame or section, is refused with a notice, and one drawn over a frame still lands on the canvas or card. ⌘K → Go to section … brings one into view. Everything else about a frame (drawing into it, moving, resizing, Layers, undo) is the same.
- **Smart spacing:** while a layer or selection is dragged, if no edge caught, it catches an equal gap — the same space on both sides of it between two neighbours, or the space two neighbours already have between them — and shows the gap's size on a marker (`spacingSnap` in `spacing.ts`; ⌃ / ⌘ turns it off with the rest of snapping). The same catch works on the edge you drag when resizing (`edgeSpacingSnap`). **Tidy up spacing** (right-click, or ⌘K) lays two or more layers out as the rows they're in: layers in a row are spaced evenly along it and the rows evenly down the page, each gap the average gap now rounded to the nearest spacing token; a top or left edge within a quarter of the layer's size of lining up is lined up, other offsets are kept, and the top-left stays put. One undo step.
- **Scale tool (K):** corner handles round the selection (a lone frame too) and a drag scales everything in proportion, which a plain resize doesn't: positions and sizes of what's inside a frame or group (all the way down), **text size and line height**, **corner radius**, an auto layout's gap and padding, a frame's grid and min / max sizes. Shift is ignored; ⌥ scales from the centre. Without dragging: ⌘K → "Scale selection by 150%", or type `150%`, `2x` or `scale 0.5x` in Quick actions (`scaleSelectionBy`). Text, image and radius changes are ordinary edits, so the whole drag is one undo step. A placed library component or a reference can't be resized by handles, so it is drawn bigger instead (`zoom` in `nest.ts`, CSS `zoom` on its content; a fixed width scales with it; the panel shows "Scaled 2×" with Reset size, and the export says to draw it that much larger). A turned layer scales about its middle. A locked layer isn't in the selection to scale. The maths for a record is `scaleFields` in `scale-fields.ts`.
- **Quick actions (⌘K or ⌘/):** one search box for every command that applies right now — tools, add or swap a component, arrange, align, tidy, view toggles, pages, panels. `buildCommands` in `quick-actions.tsx` lists them (add one there when you add a command, and keep its shortcut in step with `shortcuts.tsx`); `command-rank.ts` ranks them (every word must match; name start and word start rank higher; letters in order match last) and reads what's typed as a command (`parseTyped`: `150%`, `2x`, `opacity 40`). With a search, "Go to …" finds any layer by name or text and brings it into view; sections are always listed. With no search, the commands run last come first (kept in this browser only, `CANVAS_KEYS.quick`).
- **Images:** files live in IndexedDB (`design-canvas` / `images`), and only the placement is in localStorage.
- **References:** copied card elements (`snapshot.ts`), Figma links, and Figma frames decoded from the clipboard (`figma-paste.ts`; the raw clipboard is kept so a newer reader can rebuild them). Snapshot markup is cleaned twice by `sanitizeSnapshot`, which also blocks raw-text and foreign elements and pinned positions.
  A reference is a canvas-made element like the others: a click selects it whole and a drag moves it, it goes into frames, groups and auto layouts (⌘G, ⌥⌘G, ⇧A), and once it's selected a click goes to the element inside, as with a frame in Figma. Copying a card's own element (⌘C / ⌘V, ⌥-drag) is how a piece of a card becomes something to arrange: the copy lands exactly over the original.

### Pages

The canvas has pages, as Figma's (Layers → Pages). A page is its own layers, edits, notes and camera; the code cards can show on any of them (View → Code cards on this page; new pages start without). Page 1 is the canvas as it was before pages, on the original keys. Switching page reloads the app onto it, so every store loads its keys the usual way (`pages-store.ts`: `prefixFor`, `switchTo`; `storage-keys.ts` builds the keys from the current page once, at load). Duplicate copies a page's keys (and its Figma clipboards); Delete (asks first) removes them. Image files are shared across pages, so the clean-up of unused files keeps what **any** page points at (`imageIdsOf`).

### Storage keys

All are in localStorage under `design-canvas:*` (a page other than the first keeps its own under `design-canvas:p:<id>:*`); `BASE` in `pages-store.ts` is the prefix:
- `pages` (shared), `tools` (shared) — the pages list; the person's view settings;
- per page: `layout` — the camera and card positions;
- per page: `edits` — the change records;
- per page: `texts`, `shapes`, `images`, `imports`, `components` — the placed elements;
- per page: `annotations` — Annotate mode;
- per page: `figma-raw:<id>` — each Figma paste's raw clipboard.

They're per browser. To share a page, use **View → Download this page**: it saves everything the page keeps, plus image files and Figma clipboards, as one `.json` file. **Open canvas file into this page…** replaces the current page with one; every store reads and checks it on reload, as it does its own data.

## Common tasks

**Add a card.** Put a `<name>.canvas.tsx` file anywhere in the app, next to the component it shows:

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

Each exported component is a card: the default export is "Pricing table", the others "Pricing table · Empty", side by side. It shows up without a restart (a new top-level folder needs one). `export const card = { id, name, width, height }` sets any of those; the width is 360 if you don't.

- A card renders in the browser only, with no providers from the app's layouts, so give it mock data and client-safe code. One that throws shows its error in its place.
- Its `id` comes from the file's path, and saved positions key on it. Before you move or rename a file, set `card.id` to the old one to keep its place.
- Cards are part of `/canvas` in a production build too.

`CANVAS_ITEMS` in `registry.tsx` is the other way, for a card that needs a fixed first position: write the component in `previews/` and add an entry with a new stable `id`.

Where there are such cards, a person can take one off a page with the ✕ beside its name, and put the cards back from View → **Code cards on this page** (the menu item shows only when there are cards). Which cards a page shows is kept with the page (`hidden` on the page in `pages-store.ts`), never in the code: the code says what cards exist.

**Add a property control.**
1. Add a `Control` to `CONTROLS` in `controls.ts`, using `colorControl`, `stepControl` or `keywordControl`. Its `section` places it in the panel.
2. If it sets a CSS property that isn't already allowed, add the property to `PROPS` (and the value's shape to `VALUE`) in `edits-storage.ts`. Otherwise saved edits of it are dropped on reload.

**Use the app's own components.** Nothing to do for those in `components/ui` or `src/components/ui`; `withDesignCanvas(config, { components: ["src/design-system"] })` reads other folders instead. `read-components.cjs` reads the source, not the types TypeScript works out:

- **Props** come from `cva` variants, string unions, booleans and strings, in the file itself. A type imported from another file isn't followed, so that component isn't listed.
- **A stock entry** (Button, Tabs) is drawn with the app's file when it exports the same names and isn't built on Base UI. Button, Badge and the like then take all their props from it; a compound one takes its variants.
- **Any other component** gets an entry under "Your app" if it's the only one its file exports and needs nothing the panel can't write. For the rest, write a card.

**Use the app's own tokens.** `read-theme.cjs` reads `@theme` in the stylesheet that imports Tailwind, and the files it imports. With the shipped `tokens.json`, the app's colours, type or radii replace the file's when it has enough of them (6 colours, 3 text sizes, 1 radius). With a `tokens.json` of your own (a changed `$meta.name`), the file's stay and the app's are added.

**Add a stock library component.** Read its source (`components/ui/<name>.tsx`), then add an entry to `STOCK` in `library.tsx`: an id, a capitalised name, the import path, only the props and variants that exist in the code, `render` and `jsx`. Nothing else changes — the Assets tab, the panel and the export read it.

**Add a placed-element kind.** Extend `PlacedStore` with a reader, render it with `hostOf` / `placeStyle` / `isLoose` and `usePlacedLayer()`, give it a `canvas-<kind>/` src and a `data-canvas-<kind>` marker, and add it everywhere the existing kinds are listed — grep for `data-canvas-component` and `components-store` to find them: the `PLACED` selectors (`nesting.ts`, `marquee.tsx`, `snap.ts`, `arrange.ts`, `multi-resize.tsx`, `clipboard.ts`), `entityOf` / `patch` / `flowKids` (`entities.ts`), `STORES` (`placed-history.ts`), `carry` (`move.ts`), the delete chains (`arrange.ts`, `canvas-editor.tsx`), `hitElement`, Layers (`left-panel.tsx`), `isPlacedSrc` (`editor-store.ts`), the export, and the storage key (`storage-keys.ts`, `pages-store.ts`).

## Exporting an image

Select one layer (a frame, a group, a card's element) and use the Properties panel's **Export** section (scale 1×–3×, PNG or SVG; **Copy** puts a PNG on the clipboard), right-click → **Copy as PNG**, or ⇧⌘C. The layer is exported as shown, in the current theme, upright, without hidden layers, the layout grid or any editor mark. It's the browser drawing the page (`export-image.ts`): the layer is cloned with every computed style written on it, its pictures and the fonts it uses are made into data URLs so nothing external remains, and the lot goes in an SVG's `foreignObject`, which is drawn on a canvas for the PNG. A PNG is capped at 8192 px a side (the notice says when the scale was lowered); a picture that can't be fetched is left out and counted.

- The **SVG** is the page's markup inside an SVG: it opens in a browser and pastes into Slack or Docs, but Figma and Illustrator won't read it as vectors. There is no PDF.
- Chrome is the target; Safari's `foreignObject` support is partial.
- Exporting changes nothing on the canvas: no change record, no undo step.

## Production builds vs local dev

| | Local (`next dev`) | Built (`next build`) |
| --- | --- | --- |
| Canvas, editor, placed elements, Figma paste, export (Copy) | yes, unless `NEXT_PUBLIC_CANVAS_EDITOR=0` | only with `NEXT_PUBLIC_CANVAS_EDITOR=1` (otherwise a read-only board) |
| Source tags on `previews/` and the components they use | yes, unless `NEXT_PUBLIC_CANVAS_EDITOR=0` | only with `NEXT_PUBLIC_CANVAS_EDITOR=1` |
| Changes → Save (writes `canvas-changes/` in the repo) | yes | no |

The dev-only API routes (`app/api/canvas-changes`) answer only to `next dev`, and only to requests from this machine. They start with `refuseUnlessLocalDev` (`app/api/canvas-local-only.ts`).

Everything a canvas holds stays in the browser that made it. To hand one to someone else, use **View → Download this page** and **Open canvas file into this page…**.

## Tests

```bash
pnpm test
```

These run in Node with a stub browser (`test-setup.ts`). They cover:
- the stored-record checks, Figma links, the vector path decoder and clipboard decoding;
- custom values;
- finding cards, reading the app's theme and its components (`tooling/*.test.ts`);
- `PlacedStore` limits and saving, shape naming and frame removal;
- undo steps, including a gesture's step being in place the moment it ends;
- the maths of snapping, align and distribute, resizing by a handle and moving a line's end (`direct-manipulation.test.ts`).

## The editor's own look

The editor's UI is stock shadcn/ui, so it stays neutral beside your design. Build it from `components/ui/` (shared pieces are in `panel-fields.tsx`: `SearchField`, `NumberField`, `CheckField`, `RenameInput`), with shadcn's colour names (`foreground`, `muted`, `accent`) and Tailwind's text sizes, never the brand tokens. Two things to know:

- **Marks on the canvas** (selection, handles, guides) use `foreground`; the selection keeps a gap of `background`, so it shows on a dark button too. Measuring and snapping use `destructive`. The annotation pens keep their colours.
- **Inside the world** (a card's title, a reference's tag), spread `UNTAGGED` (`boundary.tsx`) onto a `components/ui` component. Those files carry source tags, and without it the canvas's own button would be a layer of the design.

## Window size and the right-click menu

- **Narrow windows** (`tools-store.ts`, `canvas-tools.tsx`): the tool bar stays centred between the side panels but keeps clear of the zoom bar (bottom left) and inside the window. Below 800 px the zoom bar keeps only the zoom level, whose menu has the rest; below 640 px the Design / Annotate switch shows icons only.
- **Side panels take turns** when the window can't fit both with 240 px of canvas between them (`roomForBoth`): the left panel closes so Properties shows, and opening it hides Properties until it's closed again. It reopens when the window widens, unless a panel was opened or closed in between.
- **The right-click menu** (`arrange-menu.tsx`) is a shadcn/ui dropdown menu opened at the pointer; it flips when it doesn't fit, always staying inside the window. While it's open it has the keyboard, so Esc closes it and nothing else: a new window key handler must return early while `arrangeMenu.get()` is set, as the editor's and the annotations' do.

## Shortcuts

`?` opens the full list on the canvas (`shortcuts.tsx`); keep it and this in step.

- **Tools:** V move, H hand (or hold Space and drag), F frame, ⇧S section, R rectangle, O ellipse, L line, T text, I image, K scale; P, A, B and N for annotation tools. **⌘K or ⌘/** opens Quick actions.
- **Select:**
  - drag on the empty canvas for a selection box, ⇧-click to add or remove, ⌘A select all;
  - Enter / ⇧Enter selects a child / the parent, Tab / ⇧Tab the next / previous layer beside it, Esc clears.
- **Move and resize:**
  - arrows nudge by 1, ⇧ arrows by 10;
  - ⇧ while dragging keeps to one axis, ⌃ or ⌘ drags without snapping;
  - ⌥-drag (or ⌥ during a drag) leaves a copy;
  - on a handle, ⇧ keeps proportions (corners) and ⌥ resizes from the centre.
- **Arrange:**
  - ⌘G group, ⌥⌘G frame, ⇧A auto layout;
  - ⇧⌘G ungroup, ⇧⌥A remove auto layout;
  - ] and [ bring to front / send to back;
  - ⌥A / ⌥H / ⌥D align left / centre / right, ⌥W / ⌥V / ⌥S top / middle / bottom;
  - ⌃⌥H / ⌃⌥V distribute horizontally / vertically (three or more); Tidy up spacing and Section selection are in the right-click menu and Quick actions;
  - ⇧⌘L lock, ⇧⌘H hide.
- **Edit:**
  - ⌘C / ⌘V / ⌘D copy, paste, duplicate; ⇧⌘V pastes in place; right-click an empty spot → Paste here;
  - ⌥⌘C / ⌥⌘V copy and paste properties (the look: every panel control that applies);
  - 1–9 set opacity to 10–90 %, 0 to 100 %;
  - ⌫ delete, ⌘Z / ⇧⌘Z undo and redo;
  - double-click types over text; Enter, Esc or a click away keeps it.
- **View:** + and − zoom (or ⌘-scroll), ⇧1 fit all, ⇧2 zoom to the selection, ⇧0 100%, ⇧R rulers, ⇧G layout grids, ⌘F search layers, X X-ray, E preview, hold ⌥ to measure.

## Known limits

- A card's own elements can't be regrouped, moved, aligned, locked or hidden; that's a code change — or ⌥-drag a copy out and arrange the copy. A selection box picks canvas-made elements only.
- Pulling on a card's own element (editor/card-drag.ts) answers instead of doing nothing, one of three ways, picked in Quick actions (⌘K, "Dragging a card's element…") and kept in this browser: **lift** a copy out to carry, as ⌥-drag does (the default); a **notice** saying why it can't move; or a **hint** beside the pointer that lights up the card's move handle. A click still just selects.
- A layer in an auto layout can't be resized from its left or top (the flow places it), nor on a side the layout fills; a frame's own size only applies on a side set to Fixed.
- Smart spacing looks at what's on screen and what overlaps the dragged box on the other axis; it snaps against the two neighbours beside it and shows the gap it matched.
- Resizing several elements (or a group) scales what's in them; references move, and an auto layout only takes a side set to Fixed. A selection with a turned layer has no shared box; a turned layer's resize doesn't snap, and constraints on a turned child aren't adjusted.
- **Figma images:** Figma's clipboard only references images, so they paste as placeholders. Add the image yourself with the Image tool (or by dropping the file on the canvas), or bring it in from the Figma file yourself.
- **Figma vectors:** they're drawn from the clipboard's path data. A vector whose data doesn't decode cleanly stays a placeholder.
- **Mixed text styles from Figma** come through as styled runs. Retyping such a text keeps only the layer's own style.

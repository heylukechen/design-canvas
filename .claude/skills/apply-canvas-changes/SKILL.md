---
name: apply-canvas-changes
description: Apply a change list from the design canvas to the source code, using the design system's classes and tokens. /canvas → Changes → Save writes one to canvas-changes/*.md; Copy gives the same Markdown, starting "# Canvas changes". Use when asked to apply canvas changes, a canvas-changes file or a pasted change list.
argument-hint: "[change list file]"
---

# Apply canvas changes

A designer edited the live cards on /canvas. The canvas never writes to the code; it records the edits as a Markdown change list, one section per source line, for you to apply. Apply them the way a developer on this codebase would. Every edit ends up either applied or named in your report: never drop one silently.

## 1. Pick the change list

- A file named here: $ARGUMENTS
- A change list pasted in the conversation: save it as `canvas-changes/pasted-<date>-<time>.md` first.
- Otherwise the newest `canvas-changes/*.md`. Each save holds every edit on the canvas at that moment, so the newest covers older ones: apply only that one, and name the older ones in your report.
- None: stop, and tell the user how to make one. Run the dev server, open /canvas, make the edits, then Changes → Save (or Copy, and paste it here).

## 2. Find where each edit goes

From the folder that holds `canvas-changes/`, run:

```
node app/canvas/tooling/check-changes.mjs [file]
```

For every source line it reports one of these:

- **ok**: the JSX tag is still at that line and column. Apply it there.
- **moved: now :N:C**: the code changed after the save, and the same tag is now at line N (the nearest, if there are several). Check that the From values match that element before applying.
- **gone** or **file not found**: find the element from the card named and the From values. If you can't tell which element it is, don't guess: report it.
- **not checked**: saved by an older canvas that didn't record the tag. Read the line and make sure it is the element the section describes.

It lists each file's lines bottom-up. Apply them in that order, so one edit doesn't move the lines of those still to do.

## 3. Apply each section

First read `app/canvas/tokens.json` and the app's Tailwind theme, so you write the classes this project uses. A token with a `class` in `tokens.json` uses that class: radius "pill" is `rounded-md`, not `rounded-pill`. A token that isn't in `tokens.json` comes from the app's own `@theme` and goes by its Tailwind name: fill "ocean-500" is `bg-ocean-500`, radius "panel" is `rounded-panel`. Spacing steps follow Tailwind's scale: "6 · 24px" is `6`, as in `px-6`.

**Style edits** (rows with a CSS column). The To column names a token; the CSS column shows what the canvas set. Put that token's class on the element (`px-6`, `gap-4`, `bg-card`, `rounded-md`), and remove the class that produced the From value. Padding X 4 → 6 on an element with `p-4` becomes `px-6 py-4`. A "custom · 18px" value has no token: use the nearest token and say so. Never write the CSS as an inline style.

- If the element's classes come from a variant, a prop or a shared component, make the change at the line given: pass a prop the component already has (`variant`, `size`), or add a className there. Don't edit shared components (`components/ui/` and the like) for a change made to one usage. If the right fix really is in the shared component, ask first.
- An edit on a line inside a `.map()` was made to every element that line renders, as the designer saw it.
- If the line already has the To value, an earlier run applied it: skip it, and say so.

**Prop edits** (the last column reads `prop: variant="secondary"`). The designer changed a component's prop at that line: set it there, the way the column writes it. If the code computes the prop, as in `variant={done ? "secondary" : "default"}`, change the value in the case the designer was looking at, and keep the condition. If you can't tell which case that was, ask.

**Text edits** (From and To in quotes). Change the words where they come from: the literal on the line, or the mock data, prop or constant it renders. "(element 2 of 5)" says which item of a list it was.

**New text elements, shapes, images and components.** Build each as real JSX in the component the named card renders (its `*.canvas.tsx` file, or its entry in `app/canvas/registry.tsx`, shows which), placed as the section describes, with the project's classes:

- A frame is a container. Auto layout becomes flex with the gap and padding given.
- Images were saved in `canvas-changes/assets/`. Copy the ones used to where the app keeps images (usually `public/`).
- Components come with their JSX and import path.
- Anything "on the canvas, outside any card" is a sketch with no place in the code yet: ask where it goes.

**Edits on a reference "from /some-route"**: apply them at the source line given, like card edits.

**Figma frames and "Bring in as live cards"**: these ask for new canvas cards. Build them only if the user asked for that; otherwise list them in the report.

**Notes** are the designer's comments. Do what a clear note asks, along with the edits it sits beside. List the rest in your report as questions.

## 4. Check and hand back

- Run the project's type check and lint (whatever scripts `package.json` has).
- Once every edit is applied or reported, move the change list into `canvas-changes/applied/`, creating the folder if needed. Leave `canvas-changes/assets/` where it is.
- Report:
  - the changes, by file;
  - anything skipped or not placed, and why;
  - the questions from notes.
- Tell the designer to reload /canvas, check the cards, then click Changes → Reset all, and Clear under "Not found in the current code" if that shows. Until they do, the canvas keeps laying the old edits over the new code and puts them in the next save.

"use client"

import * as React from "react"
import {
  Camera,
  ChevronDown,
  ChevronRight,
  Circle,
  Columns3,
  Component,
  Diamond,
  Eye,
  EyeOff,
  PenTool as FigmaIcon,
  Hash,
  Image as ImageIcon,
  LayoutGrid,
  ListCollapse,
  Lock,
  LockOpen,
  PenLine,
  Search,
  Rows3,
  Shapes,
  Square,
  SquareDashed,
  Type,
  X,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { useCanvasItems } from "../use-canvas-items"
import {
  type Home,
  layerIds,
  moveLayers,
  sortLayers,
  toggleHidden,
  toggleLocked,
} from "./arrange"
import { arrangeMenu } from "./arrange-menu"
import { entityOf } from "./entities"
import { components } from "./components-store"
import { imports } from "./imports-store"
import { shapes } from "./shapes-store"
import { texts } from "./texts-store"
import { AssetsView } from "./assets-view"
import { PagesView } from "./pages-view"
import { editor, srcOf } from "./editor-store"
import { images } from "./images-store"
import { ownText } from "./own-text"
import { trackPointer } from "./placed-store"
import type { CanvasShape } from "./shapes-store"
import {
  LEFT_PANEL,
  RULER,
  panelTop,
  rightPanelShown,
  tools,
} from "./tools-store"

/**
 * The left panel, as in Figma: Layers — one list of what's on the canvas:
 * the layers made on it, then every card as a frame with its elements
 * nested inside, design-system components marked as instances — and Assets,
 * the library of components that can be placed.
 */
export function LeftPanel() {
  React.useSyncExternalStore(tools.subscribe, tools.getVersion, () => 0)
  // Its top follows the toolbar, which depends on the Properties panel too.
  React.useSyncExternalStore(editor.subscribe, editor.getVersion, () => 0)
  const tab = tools.leftPanel
  if (!tab) return null
  const side = tools.rulers ? RULER + 8 : 12
  const top = panelTop(rightPanelShown(editor.enabled))
  return (
    <aside
      aria-label="Layers and assets"
      className="fixed bottom-16 z-50 flex flex-col overflow-hidden rounded-[10px] border border-border bg-background text-foreground shadow-md"
      style={{ left: side, top, width: LEFT_PANEL }}
    >
      <header className="flex items-center gap-1 border-b border-border px-2 py-1.5">
        <div
          role="tablist"
          aria-label="Left panel"
          className="flex flex-1 gap-0.5"
        >
          {(["layers", "assets"] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => tools.setLeftPanel(t)}
              className={cn(
                "type-label-sm rounded-md px-2 py-1 whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                tab === t
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t === "layers" ? "Layers" : "Assets"}
            </button>
          ))}
        </div>
        {tab === "layers" && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Collapse all layers"
            title="Collapse all"
            onClick={() => collapseAll.current?.()}
          >
            <ListCollapse />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Close panel"
          onClick={() => tools.setLeftPanel(null)}
        >
          <X />
        </Button>
      </header>
      {tab === "assets" ? (
        <AssetsView />
      ) : (
        <>
          <PagesView />
          <LayersView />
        </>
      )}
    </aside>
  )
}

type LayerNode = { key: string; el: HTMLElement; children: LayerNode[] }

// Set by the Layers view; the panel header's Collapse all calls it.
const collapseAll: { current: (() => void) | null } = { current: null }

/** Tagged elements under `root`, nested as in the DOM; untagged wrappers flatten away. */
function buildTree(root: Element, counts: Map<string, number>): LayerNode[] {
  const out: LayerNode[] = []
  for (const child of root.children) {
    if (!(child instanceof HTMLElement)) continue
    if (child.hasAttribute("data-src")) {
      const src = srcOf(child)
      const n = counts.get(src) ?? 0
      counts.set(src, n + 1)
      out.push({
        key: `${src}#${n}`,
        el: child,
        // A placed component's insides are the library's: not layers.
        children: child.hasAttribute("data-canvas-component")
          ? []
          : buildTree(child, counts),
      })
    } else out.push(...buildTree(child, counts))
  }
  return out
}

/**
 * Canvas-made layers listed as they stack — top first — or, inside an auto
 * layout, in its flow; anything else (a card's own elements) keeps its place.
 */
function orderNodes(nodes: LayerNode[]): LayerNode[] {
  const slots = nodes.flatMap((n, i) => (entityOf(n.el) ? [i] : []))
  if (slots.length < 2) return nodes
  const flow = !!nodes[slots[0]!]!.el.parentElement?.hasAttribute("data-auto")
  const sorted = sortLayers(
    slots.map((i) => ({
      node: nodes[i]!,
      el: nodes[i]!.el,
      rec: entityOf(nodes[i]!.el)!.rec,
    })),
    flow
  )
  const out = [...nodes]
  slots.forEach((slot, k) => (out[slot] = sorted[k]!.node))
  return out
}

/** What a layer is called in the list, for searching it. */
const layerLabel = (el: HTMLElement) =>
  `${el.getAttribute("data-layer") ?? el.tagName.toLowerCase()} ${ownText(el)} ${el.getAttribute("aria-label") ?? ""}`.toLowerCase()

/**
 * The layers matching a search, with the rows above them. A layer that
 * matches keeps everything inside it; one that doesn't, only what matches.
 */
function filterNodes(nodes: LayerNode[], q: string): LayerNode[] {
  return nodes.flatMap((n) => {
    if (layerLabel(n.el).includes(q)) return [n]
    const kids = filterNodes(n.children, q)
    return kids.length ? [{ ...n, children: kids }] : []
  })
}

/** Where a drag in Layers would drop: on a row, above, below or inside it. */
type Drop = { key: string; how: "before" | "after" | "into" }

// Pasted Figma layers say what they are (figma-paste.ts); in this app's own
// markup a capitalised layer is a component, as JSX names them.
const kindOf = (el: HTMLElement) => el.getAttribute("data-kind")
const isComponent = (el: HTMLElement, layer: string) => {
  const kind = kindOf(el)
  if (kind) return kind === "instance" || kind === "component"
  return (
    /^[A-Z]/.test(layer) &&
    !["Text", "Image", "Snapshot", "Figma frame"].includes(layer)
  )
}
const isText = (el: HTMLElement, layer: string) =>
  kindOf(el) === "text" ||
  (!kindOf(el) && (layer === "Text" || (!!ownText(el) && !el.children.length)))

/**
 * The layer's icon, as Figma draws it: auto layout by its direction, frames
 * as #, groups dashed, instances as a diamond and components as four, text
 * as T, shapes by their shape.
 */
function LayerIcon({ el }: { el: HTMLElement }) {
  const layer = el.getAttribute("data-layer") ?? el.tagName.toLowerCase()
  const kind = kindOf(el)
  const cls = "size-3.5 shrink-0 text-muted-foreground"
  if (layer === "Snapshot")
    return <Camera className={cn(cls, "text-warning")} aria-hidden />
  if (layer === "Figma frame")
    return <FigmaIcon className={cn(cls, "text-warning")} aria-hidden />
  if (layer === "Image") return <ImageIcon className={cls} aria-hidden />
  if (kind === "component")
    return (
      <Component
        className={cn(cls, "text-violet-700 dark:text-violet-300")}
        aria-hidden
      />
    )
  if (isComponent(el, layer))
    return (
      <Diamond
        className={cn(cls, "text-violet-700 dark:text-violet-300")}
        aria-hidden
      />
    )
  if (isText(el, layer)) return <Type className={cls} aria-hidden />
  if (kind === "vector") return <PenLine className={cls} aria-hidden />
  if (kind === "ellipse") return <Circle className={cls} aria-hidden />
  if (el.tagName.toLowerCase() === "svg")
    return <Shapes className={cls} aria-hidden />
  if (kind === "group") return <SquareDashed className={cls} aria-hidden />
  const cs = getComputedStyle(el)
  if (cs.display.includes("flex")) {
    return cs.flexDirection.startsWith("column") ? (
      <Rows3 className={cls} aria-hidden />
    ) : (
      <Columns3 className={cls} aria-hidden />
    )
  }
  if (cs.display.includes("grid"))
    return <LayoutGrid className={cls} aria-hidden />
  return el.children.length || kind === "frame" ? (
    <Hash className={cls} aria-hidden />
  ) : (
    <Square className={cls} aria-hidden />
  )
}

function LayersView() {
  const items = useCanvasItems()
  React.useSyncExternalStore(editor.subscribe, editor.getVersion, () => 0)
  React.useSyncExternalStore(texts.subscribe, texts.getVersion, () => 0)
  React.useSyncExternalStore(images.subscribe, images.getVersion, () => 0)
  React.useSyncExternalStore(
    components.subscribe,
    components.getVersion,
    () => 0
  )
  const importsVersion = React.useSyncExternalStore(
    imports.subscribe,
    imports.getVersion,
    () => 0
  )
  // The tree reads the page, and a new reference's portal lands in the same
  // commit as this render: read again once it's there.
  const [, reread] = React.useReducer((n: number) => n + 1, 0)
  const shapesVersion = React.useSyncExternalStore(
    shapes.subscribe,
    shapes.getVersion,
    () => 0
  )
  React.useEffect(() => reread(), [importsVersion, shapesVersion])
  const [open, setOpen] = React.useState<Set<string>>(() => new Set())
  // The frame, group or shape whose name is being typed over.
  const [renaming, setRenaming] = React.useState<string | null>(null)
  const list = React.useRef<HTMLDivElement>(null)
  // A layer being dragged: the row it would drop on, and where on it.
  const [drop, setDrop] = React.useState<Drop | null>(null)
  // The search box: only layers (and cards) that match show, all open.
  const [query, setQuery] = React.useState("")
  const justDragged = React.useRef(false)

  const selected = editor.live()
  const counts = new Map<string, number>()
  const cards = items.map((item) => {
    const root = document.querySelector(
      `[data-canvas-item="${CSS.escape(item.id)}"]`
    )
    return {
      key: `card:${item.id}`,
      name: item.name,
      children: root ? buildTree(root, counts) : [],
    }
  })
  const free = [...document.querySelectorAll("[data-canvas-free]")].flatMap(
    (c) => buildTree(c, counts)
  )

  // Everything above the selection opens, so a canvas click reveals its layer.
  const reveal = new Set<string>()
  const walk = (nodes: LayerNode[], path: string[]) => {
    for (const n of nodes) {
      if (selected.includes(n.el)) path.forEach((k) => reveal.add(k))
      walk(n.children, [...path, n.key])
    }
  }
  cards.forEach((c) => walk(c.children, [c.key]))
  walk(free, ["card:free"])

  // Rows that hold the selection get a lighter tint, as in Figma.
  const holds = new Set<string>()
  const mark = (nodes: LayerNode[]): boolean => {
    let any = false
    for (const n of nodes) {
      if (mark(n.children)) {
        holds.add(n.key)
        any = true
      }
      if (selected.includes(n.el)) any = true
    }
    return any
  }
  for (const c of cards) if (mark(c.children)) holds.add(c.key)
  mark(free)

  // Collapse all: only the selection's path stays open.
  React.useEffect(() => {
    collapseAll.current = () => setOpen(new Set())
    return () => {
      collapseAll.current = null
    }
  }, [])

  const q = query.trim().toLowerCase()
  const isOpen = (key: string) => !!q || open.has(key) || reveal.has(key)
  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (isOpen(key)) {
        next.delete(key)
        reveal.delete(key)
      } else next.add(key)
      return next
    })

  // Keep the selected layer in view.
  const selKey = selected[0] ? srcOf(selected[0]) : ""
  React.useEffect(() => {
    list.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" })
  }, [selKey])

  const pick = (el: HTMLElement, additive: boolean) => {
    if (!editor.enabled) editor.setEnabled(true)
    if (tools.mode !== "design") tools.setMode("design")
    editor.select(el, additive)
  }

  const findNode = (key: string): LayerNode | null => {
    const walk = (nodes: LayerNode[]): LayerNode | null => {
      for (const n of nodes) {
        if (n.key === key) return n
        const inner = walk(n.children)
        if (inner) return inner
      }
      return null
    }
    return (
      walk(free) ??
      cards.reduce<LayerNode | null>((f, c) => f ?? walk(c.children), null)
    )
  }

  /** Where the pointer would drop: a card, or a layer's top, bottom or inside. */
  const dropAt = (x: number, y: number) => {
    const row = document
      .elementFromPoint(x, y)
      ?.closest<HTMLElement>("[data-layer-key]")
    const key = row?.getAttribute("data-layer-key")
    if (!row || !key) {
      // Below the last row: loose on the canvas, at the bottom.
      const box = list.current?.getBoundingClientRect()
      if (box && x >= box.left && x <= box.right && y > box.top)
        return { target: { item: null } as Home, before: null, mark: null }
      return null
    }
    if (key.startsWith("card:")) {
      const home: Home = { item: key.slice(5) }
      return {
        target: home,
        before: layerIds(home)[0] ?? null,
        mark: { key, how: "into" } as Drop,
      }
    }
    const ent = entityOf(findNode(key)?.el ?? document.body)
    if (!ent) return null
    const r = row.getBoundingClientRect()
    const f = (y - r.top) / r.height
    const container =
      ent.store === "shape" &&
      ["frame", "group"].includes((ent.rec as CanvasShape).kind)
    const how: Drop["how"] =
      container && f >= 0.25 && f <= 0.75
        ? "into"
        : f < (container ? 0.25 : 0.5)
          ? "before"
          : "after"
    const mark = { key, how }
    if (how === "into") {
      const home: Home = { item: ent.rec.item, parent: ent.rec.id }
      return { target: home, before: layerIds(home)[0] ?? null, mark }
    }
    const home: Home = { item: ent.rec.item, parent: ent.rec.parent }
    if (how === "before") return { target: home, before: ent.rec.id, mark }
    const ids = layerIds(home)
    return {
      target: home,
      before: ids[ids.indexOf(ent.rec.id) + 1] ?? null,
      mark,
    }
  }

  /** A press on a layer's row: past a few px it drags the layer (or the selection). */
  const startDrag = (n: LayerNode, e: React.PointerEvent) => {
    if (e.button !== 0 || !entityOf(n.el)) return
    if ((e.target as HTMLElement).closest("button, input")) return
    const press = { x: e.clientX, y: e.clientY }
    let started = false
    let last = { x: press.x, y: press.y }
    let timer: ReturnType<typeof setInterval> | undefined
    const scroll = () => {
      const box = list.current
      if (!box) return
      const r = box.getBoundingClientRect()
      if (last.y < r.top + 24) box.scrollTop -= 8
      else if (last.y > r.bottom - 24) box.scrollTop += 8
    }
    trackPointer(
      (ev) => {
        last = { x: ev.clientX, y: ev.clientY }
        if (
          !started &&
          Math.hypot(ev.clientX - press.x, ev.clientY - press.y) < 4
        )
          return
        if (!started) {
          started = true
          if (!editor.live().includes(n.el)) pick(n.el, false)
          timer = setInterval(scroll, 32)
        }
        setDrop(dropAt(ev.clientX, ev.clientY)?.mark ?? null)
      },
      (ev) => {
        clearInterval(timer)
        setDrop(null)
        if (!started) return
        // The click that follows a drag isn't a pick.
        justDragged.current = true
        setTimeout(() => (justDragged.current = false))
        const hit = ev ? dropAt(ev.clientX, ev.clientY) : null
        if (hit) moveLayers(editor.live(), hit.target, hit.before)
      }
    )
  }

  const renderNodes = (nodes: LayerNode[], depth: number): React.ReactNode =>
    orderNodes(nodes).map((n) => {
      const layer =
        n.el.getAttribute("data-layer") ?? n.el.tagName.toLowerCase()
      const text = ownText(n.el)
      const isSel = selected.includes(n.el)
      // Canvas-made layers can be locked and hidden; shapes, frames and
      // groups renamed (a text is named by its words, an image by its file).
      const ent = entityOf(n.el)
      const shapeId = n.el.getAttribute("data-canvas-shape")
      const rename = (value: string) => {
        const name = value.trim().slice(0, 60)
        if (shapeId && name && name !== layer)
          shapes.update(shapeId, { name }, true)
        setRenaming(null)
      }
      return (
        <React.Fragment key={n.key}>
          <div
            role="treeitem"
            aria-selected={isSel}
            aria-expanded={n.children.length ? isOpen(n.key) : undefined}
            data-layer-key={n.key}
            data-drop={drop?.key === n.key ? drop.how : undefined}
            onPointerDown={(e) => startDrag(n, e)}
            className={cn(
              "data-[drop=after]:shadow-[inset_0_-2px_0_0_var(--brand-from)] data-[drop=before]:shadow-[inset_0_2px_0_0_var(--brand-from)] data-[drop=into]:ring-1 data-[drop=into]:ring-brand-from",
              "group/row type-small flex h-8 w-max min-w-full shrink-0 cursor-default items-center gap-2 rounded-md pr-2 whitespace-nowrap select-none",
              ent?.rec.hidden && "text-muted-foreground",
              isSel
                ? "bg-brand-tint text-brand-tint-ink"
                : holds.has(n.key)
                  ? "bg-brand-tint/40 hover:bg-brand-tint/60"
                  : "hover:bg-muted"
            )}
            style={{ paddingLeft: 6 + depth * 16 }}
            onClick={(e) => !justDragged.current && pick(n.el, e.shiftKey)}
            onDoubleClick={() => shapeId && setRenaming(n.key)}
            onContextMenu={(e) => {
              // The same menu as on the canvas, for this layer.
              e.preventDefault()
              if (!editor.live().includes(n.el)) pick(n.el, false)
              arrangeMenu.open(e.clientX, e.clientY)
            }}
            onMouseEnter={() => editor.hover(n.el)}
            onMouseLeave={() => editor.hover(null)}
          >
            <Chevron
              show={n.children.length > 0}
              open={isOpen(n.key)}
              onClick={() => toggle(n.key)}
            />
            <LayerIcon el={n.el} />
            {renaming === n.key && (
              <input
                autoFocus
                defaultValue={layer}
                aria-label="Layer name"
                maxLength={60}
                onFocus={(e) => e.currentTarget.select()}
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onBlur={(e) => rename(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") rename(e.currentTarget.value)
                  if (e.key === "Escape") setRenaming(null)
                }}
                className="type-small h-6 w-40 rounded-sm bg-background px-1 text-foreground ring-1 ring-brand-from outline-none"
              />
            )}
            <span
              className={cn(
                "max-w-72 truncate",
                renaming === n.key && "hidden",
                isComponent(n.el, layer) &&
                  "text-violet-700 dark:text-violet-300"
              )}
            >
              {["Image", "Snapshot", "Figma frame"].includes(layer)
                ? (n.el.getAttribute("aria-label") ?? layer)
                : // Figma names text layers by their words; so do pasted ones.
                  isText(n.el, layer) && !kindOf(n.el)
                  ? text || layer
                  : layer}
            </span>
            {text && isComponent(n.el, layer) && (
              <span className="max-w-48 truncate text-muted-foreground">
                {text}
              </span>
            )}
            {ent && (
              <span className="ml-auto flex shrink-0 items-center pl-2">
                <LayerToggle
                  on={!!ent.rec.locked}
                  label={ent.rec.locked ? "Unlock" : "Lock"}
                  onClick={() => toggleLocked([n.el])}
                >
                  {ent.rec.locked ? <Lock /> : <LockOpen />}
                </LayerToggle>
                <LayerToggle
                  on={!!ent.rec.hidden}
                  label={ent.rec.hidden ? "Show" : "Hide"}
                  onClick={() => toggleHidden([n.el])}
                >
                  {ent.rec.hidden ? <EyeOff /> : <Eye />}
                </LayerToggle>
              </span>
            )}
          </div>
          {n.children.length > 0 &&
            isOpen(n.key) &&
            renderNodes(n.children, depth + 1)}
        </React.Fragment>
      )
    })

  return (
    <>
      <label className="mx-2 mt-2 flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-border px-2 focus-within:ring-2 focus-within:ring-ring/50">
        <Search
          className="size-3.5 shrink-0 text-muted-foreground"
          aria-hidden
        />
        <input
          data-layers-search
          type="search"
          value={query}
          placeholder="Search layers (⌘F)"
          aria-label="Search layers"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setQuery("")
              e.currentTarget.blur()
            }
          }}
          className="type-small min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
        />
      </label>
      <div
        ref={list}
        role="tree"
        aria-label="Layers"
        // Deep trees scroll sideways, as in Figma, rather than squeezing names.
        className="flex flex-1 flex-col gap-px overflow-auto px-2 py-2"
      >
        {/* One list, as in Figma: what was made on the canvas (the newest
          on top), then the cards, each a frame with its elements inside. */}
        {renderNodes(q ? filterNodes(free, q) : free, 0)}
        {cards.map((c) => {
          const kids =
            !q || c.name.toLowerCase().includes(q)
              ? c.children
              : filterNodes(c.children, q)
          if (q && !kids.length) return null
          return (
            <React.Fragment key={c.key}>
              <div
                role="treeitem"
                aria-selected={false}
                aria-expanded={isOpen(c.key)}
                data-layer-key={c.key}
                data-drop={drop?.key === c.key ? drop.how : undefined}
                className={cn(
                  "data-[drop=into]:ring-1 data-[drop=into]:ring-brand-from",
                  "type-label-sm flex h-8 w-max min-w-full shrink-0 cursor-default items-center gap-2 rounded-md pr-3 pl-1.5 whitespace-nowrap select-none",
                  holds.has(c.key)
                    ? "bg-brand-tint/40 hover:bg-brand-tint/60"
                    : "hover:bg-muted"
                )}
                onClick={() => {
                  toggle(c.key)
                  if (c.children[0]) pick(c.children[0].el, false)
                }}
              >
                <Chevron
                  show
                  open={isOpen(c.key)}
                  onClick={() => toggle(c.key)}
                />
                <Hash
                  className="size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden
                />
                <span>{c.name}</span>
              </div>
              {isOpen(c.key) && renderNodes(kids, 1)}
            </React.Fragment>
          )
        })}
      </div>
    </>
  )
}

/** Lock or eye on a layer's row: shown on hover, and while it's on. */
function LayerToggle({
  on,
  label,
  onClick,
  children,
}: {
  on: boolean
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      title={label}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      className={cn(
        "flex size-6 items-center justify-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/50 [&_svg]:size-3.5",
        !on && "opacity-0 group-hover/row:opacity-100"
      )}
    >
      {children}
    </button>
  )
}

function Chevron({
  show,
  open,
  onClick,
}: {
  show: boolean
  open: boolean
  onClick: () => void
}) {
  if (!show) return <span className="size-4 shrink-0" />
  return (
    <button
      type="button"
      aria-label={open ? "Collapse" : "Expand"}
      className="flex size-4 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground"
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
    >
      {open ? (
        <ChevronDown className="size-3.5" />
      ) : (
        <ChevronRight className="size-3.5" />
      )}
    </button>
  )
}

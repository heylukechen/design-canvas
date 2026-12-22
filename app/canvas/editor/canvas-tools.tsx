"use client"

import {
  ChevronDown,
  Download,
  FolderOpen,
  Circle,
  Eye,
  Grid3x3,
  LayoutGrid,
  Hand,
  Hash,
  ImagePlus,
  Keyboard,
  MessageSquare,
  Minus,
  Monitor,
  Moon,
  Scaling,
  Search,
  Section,
  Shapes,
  MonitorSmartphone,
  MousePointer2,
  MoveUpRight,
  PanelLeft,
  Pencil,
  Play,
  Ruler,
  ScanEye,
  Square,
  StickyNote,
  Sun,
  Trash2,
  Type,
} from "lucide-react"
import { useTheme } from "next-themes"
import * as React from "react"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Separator } from "@/components/ui/separator"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

import { publishViewInsets } from "../camera"
import { pages } from "../pages-store"
import { CARDS } from "../cards"
import { AnnotationsLayer } from "./annotations"
import {
  ANNOTATION_COLORS,
  annotations,
  type AnnotateTool,
  type AnnotationColor,
} from "./annotations-store"
import { ArrangeMenu } from "./arrange-menu"
import { CanvasImagesLayer, pickImage } from "./canvas-images"
import { CanvasImportsLayer } from "./canvas-imports"
import { CanvasShapesLayer, isShapeTool } from "./canvas-shapes"
import { CanvasComponentsLayer } from "./canvas-components"
import { CanvasTextsLayer } from "./canvas-texts"
import { editor } from "./editor-store"
import { LeftPanel } from "./left-panel"
import { MeasureOverlay } from "./measure"
import { downloadCanvas, openCanvasFile } from "./canvas-file"
import { CanvasNotice, notify } from "./notice"
import { Rulers } from "./rulers"
import { QuickActions, quickActions } from "./quick-actions"
import { shortcuts, ShortcutsSheet } from "./shortcuts"
import { ScreenSizes } from "./screen-sizes"
import { type DrawnKind } from "./shapes-store"
import {
  crowded,
  inset,
  rightPanelShown,
  sides,
  tools,
  type DesignTool,
} from "./tools-store"

/**
 * The editor's bars, laid out as Figma's: at the bottom centre the tools that
 * make things — Move (V), Frame (F), Rectangle / Ellipse / Line (R, O, L),
 * Text (T), Image (I), or the annotation tools — and the Design / Annotate
 * switch; at the top centre the view: Layers panel, a View menu (Rulers ⇧R,
 * X-ray X, Screen sizes) and Preview (E), which hands clicks back to the
 * cards. Editing is otherwise always on. Also mounts the panels and layers
 * the tools draw: Layers / Assets on the left, measuring, annotations, shapes,
 * text.
 */
export function CanvasTools() {
  React.useSyncExternalStore(tools.subscribe, tools.getVersion, () => 0)
  React.useSyncExternalStore(editor.subscribe, editor.getVersion, () => 0)
  React.useEffect(() => tools.load(), [])

  const itemOfSelection = () =>
    editor
      .live()[0]
      ?.closest("[data-canvas-item]")
      ?.getAttribute("data-canvas-item") ??
    (pages.showsCards() ? CARDS[0]?.id : undefined) ??
    null
  const design = tools.mode === "design"
  // Centred between the side panels, or over the window when it doesn't fit
  // there (the panels then start below it).
  const rightOpen = rightPanelShown(editor.enabled)
  const gap = crowded(rightOpen) ? { left: 0, right: 0 } : sides(rightOpen)
  const centre = `calc(${gap.left}px + (100vw - ${gap.left + gap.right}px) / 2)`
  const bar = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    const el = bar.current
    if (!el) return
    const ro = new ResizeObserver(() => tools.setToolbarWidth(el.offsetWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // The tool bar shares the bottom edge with the canvas's zoom bar (bottom
  // left): measured, so a narrow window moves the tool bar off it.
  const tray = React.useRef<HTMLDivElement>(null)
  const [bottom, setBottom] = React.useState({ half: 0, zoomRight: 0 })
  React.useEffect(() => {
    const el = tray.current
    const zoom = document.querySelector("[data-zoom-bar]")
    if (!el) return
    const measure = () =>
      setBottom({
        half: el.offsetWidth / 2,
        zoomRight: zoom?.getBoundingClientRect().right ?? 0,
      })
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    if (zoom) ro.observe(zoom)
    return () => ro.disconnect()
  }, [])
  React.useEffect(() => tools.watchWindow(), [])
  // Tell the canvas what the panels and bars cover, for Fit all.
  React.useEffect(() => {
    const side = sides(rightOpen)
    publishViewInsets({
      left: side.left,
      right: side.right,
      // The View bar on top, the tool bar and camera bar below.
      top: inset() + 44,
      bottom: 56,
    })
  })
  // Tells the canvas's own bar the editor is here (see canvas-host).
  React.useEffect(() => {
    document.documentElement.setAttribute("data-canvas-editor", "")
    return () => document.documentElement.removeAttribute("data-canvas-editor")
  }, [])

  return (
    <>
      {tools.xray && <style>{XRAY_CSS}</style>}
      {tools.rulers && <Rulers />}
      <MeasureOverlay />
      {tools.sizesItem && <ScreenSizes item={tools.sizesItem} />}
      <CanvasShapesLayer />
      <CanvasTextsLayer />
      <CanvasComponentsLayer />
      <CanvasImagesLayer />
      <CanvasImportsLayer />
      <AnnotationsLayer />
      <LeftPanel />
      <ArrangeMenu />
      <CanvasNotice />
      <ShortcutsSheet />
      <QuickActions />
      <style>{HIDDEN_CSS}</style>

      {/* Top centre: view controls, Figma's top bar. */}
      <div
        role="toolbar"
        aria-label="View"
        className="fixed z-50 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-border bg-background p-1 shadow-sm"
        ref={bar}
        style={{ top: inset(), left: centre }}
      >
        <ToolButton
          pressed={!!tools.leftPanel}
          onClick={() => tools.setLeftPanel(tools.leftPanel ? null : "layers")}
          label="Layers panel"
        >
          <PanelLeft />
        </ToolButton>
        <ViewMenu
          onSizes={() =>
            tools.showSizes(tools.sizesItem ? null : itemOfSelection())
          }
        />
        <Separator
          orientation="vertical"
          className="mx-1 h-5 data-vertical:self-center"
        />
        <ToolButton
          pressed={!editor.enabled}
          onClick={() => editor.setEnabled(!editor.enabled)}
          label="Preview: click and type in the cards"
          shortcut="E"
        >
          <Play />
        </ToolButton>
        <ToolButton
          pressed={false}
          onClick={quickActions.open}
          label="Quick actions: search every tool and command"
          shortcut="⌘K"
        >
          <Search />
        </ToolButton>
        <ToolButton
          pressed={false}
          onClick={shortcuts.open}
          label="Keyboard shortcuts"
          shortcut="?"
        >
          <Keyboard />
        </ToolButton>
        {design && editor.enabled && (
          <span className="text-xs px-2 whitespace-nowrap text-muted-foreground">
            {tools.measuring ? "Measuring" : "⌥ measure"}
          </span>
        )}
        {tools.rulers &&
          (tools.guides.h.length > 0 || tools.guides.v.length > 0) && (
            <Button variant="ghost" size="sm" onClick={tools.clearGuides}>
              Clear guides
            </Button>
          )}
      </div>

      {/* Bottom centre: the tools that make things, Figma's tool bar. */}
      <div
        role="toolbar"
        aria-label="Tools"
        ref={tray}
        className="fixed bottom-3 z-50 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-border bg-background p-1 shadow-md"
        style={{
          // Centred, but clear of the zoom bar and inside the window.
          left: `clamp(${bottom.zoomRight + 8 + bottom.half}px, ${centre}, 100vw - ${12 + bottom.half}px)`,
        }}
      >
        {design ? <DesignTools /> : <AnnotateTools />}
        <Separator
          orientation="vertical"
          className="mx-1 h-5 data-vertical:self-center"
        />
        <ToggleGroup
          type="single"
          variant="outline"
          spacing={0}
          aria-label="Mode"
          value={tools.mode}
          // Pressing the one that's on would turn it off: one always is.
          onValueChange={(m) => m && tools.setMode(m as typeof tools.mode)}
        >
          <ToggleGroupItem
            value="design"
            title="Design: make and change elements"
          >
            <Shapes />
            {/* Icons only in a narrow window, to leave the zoom bar room. */}
            <span className="max-[640px]:sr-only">Design</span>
          </ToggleGroupItem>
          <ToggleGroupItem value="annotate" title="Annotate: leave feedback">
            <MessageSquare />
            <span className="max-[640px]:sr-only">Annotate</span>
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
    </>
  )
}

const SHAPE_TOOLS: {
  tool: DrawnKind
  label: string
  key: string
  icon: React.ReactNode
}[] = [
  { tool: "rect", label: "Rectangle", key: "R", icon: <Square /> },
  { tool: "ellipse", label: "Ellipse", key: "O", icon: <Circle /> },
  {
    tool: "line",
    label: "Line",
    key: "L",
    icon: <Minus className="-rotate-45" />,
  },
]

/** Select, Frame, the shape tools (one button, the rest in its menu), Text, Image. */
function DesignTools() {
  // The shape button shows the last one used, as Figma's does.
  const [lastShape, setLastShape] = React.useState<DrawnKind>("rect")
  const current =
    isShapeTool(tools.designTool) && tools.designTool !== "frame"
      ? tools.designTool
      : lastShape
  const shape = SHAPE_TOOLS.find((t) => t.tool === current) ?? SHAPE_TOOLS[0]!
  const pick = (tool: DesignTool) =>
    tools.setDesignTool(tools.designTool === tool ? "select" : tool)
  return (
    <>
      <ToolButton
        pressed={tools.designTool === "select"}
        onClick={() => tools.setDesignTool("select")}
        label="Move and select"
        shortcut="V"
        big
      >
        <MousePointer2 />
      </ToolButton>
      <ToolButton
        pressed={tools.designTool === "hand"}
        onClick={() => pick("hand")}
        label="Hand: drag to pan (or hold Space)"
        shortcut="H"
        big
      >
        <Hand />
      </ToolButton>
      <ToolButton
        pressed={tools.designTool === "frame"}
        onClick={() => pick("frame")}
        label="Frame: drag to draw a container"
        shortcut="F"
        big
      >
        <Hash />
      </ToolButton>
      <ToolButton
        pressed={tools.designTool === "section"}
        onClick={() => pick("section")}
        label="Section: drag to draw a titled area that organises the canvas"
        shortcut="⇧S"
        big
      >
        <Section />
      </ToolButton>
      <div className="flex items-center">
        <ToolButton
          pressed={SHAPE_TOOLS.some((t) => t.tool === tools.designTool)}
          onClick={() => pick(shape.tool)}
          label={`${shape.label}: drag to draw`}
          shortcut={shape.key}
          big
        >
          {shape.icon}
        </ToolButton>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="More shapes"
              className="w-4 text-muted-foreground"
            >
              <ChevronDown className="size-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="min-w-44">
            {SHAPE_TOOLS.map((t) => (
              <DropdownMenuItem
                key={t.tool}
                onSelect={() => {
                  setLastShape(t.tool)
                  tools.setDesignTool(t.tool)
                }}
              >
                {t.icon}
                {t.label}
                <DropdownMenuShortcut>{t.key}</DropdownMenuShortcut>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <ToolButton
        pressed={tools.designTool === "scale"}
        onClick={() => pick("scale")}
        label="Scale: resize the selection with its text and spacing"
        shortcut="K"
        big
      >
        <Scaling />
      </ToolButton>
      <ToolButton
        pressed={tools.designTool === "text"}
        onClick={() => pick("text")}
        label="Text: click to add text"
        shortcut="T"
        big
      >
        <Type />
      </ToolButton>
      <ToolButton
        pressed={false}
        onClick={pickImage}
        label="Image: add pictures (or drop or paste them)"
        shortcut="I"
        big
      >
        <ImagePlus />
      </ToolButton>
    </>
  )
}

/** Rulers, X-ray, screen sizes and theme: Figma keeps these in its View menu. */
function ViewMenu({ onSizes }: { onSizes: () => void }) {
  React.useSyncExternalStore(pages.subscribe, pages.getVersion, () => 0)
  const { theme, setTheme } = useTheme()
  const fileInput = React.useRef<HTMLInputElement>(null)
  // Picked, and waiting for a yes: opening it replaces this page.
  const [picked, setPicked] = React.useState<File | null>(null)
  const open = async (file: File) => {
    const problem = await openCanvasFile(file)
    if (problem) notify(problem)
  }
  return (
    <>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          setPicked(e.target.files?.[0] ?? null)
          e.target.value = ""
        }}
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" aria-label="View options">
            <Eye />
            View
            <ChevronDown className="size-3 text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72">
          <DropdownMenuCheckboxItem
            checked={tools.rulers}
            onCheckedChange={tools.toggleRulers}
          >
            <Ruler />
            Rulers and guides
            <DropdownMenuShortcut>⇧R</DropdownMenuShortcut>
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={tools.xray}
            onCheckedChange={tools.toggleXray}
          >
            <ScanEye />
            X-ray
            <DropdownMenuShortcut>X</DropdownMenuShortcut>
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={tools.grids}
            onCheckedChange={tools.toggleGrids}
          >
            <Grid3x3 />
            Layout grids
            <DropdownMenuShortcut>⇧G</DropdownMenuShortcut>
          </DropdownMenuCheckboxItem>
          {/* Only where there are cards written in code (cards.tsx). */}
          {CARDS.length > 0 && (
            <DropdownMenuCheckboxItem
              checked={pages.current.cards}
              onCheckedChange={(on) => pages.setCards(pages.current.id, on)}
            >
              <LayoutGrid />
              Code cards on this page
            </DropdownMenuCheckboxItem>
          )}
          <DropdownMenuCheckboxItem
            checked={!!tools.sizesItem}
            onCheckedChange={onSizes}
          >
            <MonitorSmartphone />
            Screen sizes
          </DropdownMenuCheckboxItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void downloadCanvas()}>
            <Download />
            Download this page
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => fileInput.current?.click()}>
            <FolderOpen />
            Open canvas file into this page…
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Theme</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
            <DropdownMenuRadioItem value="light">
              <Sun />
              Light
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="dark">
              <Moon />
              Dark
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="system">
              <Monitor />
              System
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog
        open={!!picked}
        onOpenChange={(on) => !on && setPicked(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Open this canvas file?</AlertDialogTitle>
            <AlertDialogDescription>
              It replaces the canvas in this browser. Download yours first to
              keep it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (picked) void open(picked)
                setPicked(null)
              }}
            >
              Open file
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

const ANNOTATE: {
  tool: AnnotateTool
  label: string
  key: string
  icon: React.ReactNode
}[] = [
  {
    tool: "select",
    label: "Select annotations",
    key: "V",
    icon: <MousePointer2 />,
  },
  { tool: "pen", label: "Pen", key: "P", icon: <Pencil /> },
  { tool: "arrow", label: "Arrow", key: "A", icon: <MoveUpRight /> },
  { tool: "box", label: "Box", key: "B", icon: <Square /> },
  { tool: "note", label: "Note", key: "N", icon: <StickyNote /> },
]

/** Annotation tools, plus colour and clear while one is in hand. */
function AnnotateTools() {
  React.useSyncExternalStore(
    annotations.subscribe,
    annotations.getVersion,
    () => 0
  )
  return (
    <>
      {ANNOTATE.map((t) => (
        <ToolButton
          key={t.tool}
          pressed={tools.annotate === t.tool}
          onClick={() => tools.setAnnotate(t.tool)}
          label={t.label}
          shortcut={t.key}
          big
        >
          {t.icon}
        </ToolButton>
      ))}
      {tools.annotate && (
        <>
          <Separator
            orientation="vertical"
            className="mx-1 h-5 data-vertical:self-center"
          />
          {(Object.keys(ANNOTATION_COLORS) as AnnotationColor[]).map((c) => (
            <Button
              key={c}
              variant={annotations.color === c ? "secondary" : "ghost"}
              size="icon"
              aria-label={`Annotation colour: ${c}`}
              aria-pressed={annotations.color === c}
              title={c}
              onClick={() => annotations.setColor(c)}
            >
              <span
                aria-hidden
                className="size-4 rounded-full"
                style={{ background: ANNOTATION_COLORS[c] }}
              />
            </Button>
          ))}
          {annotations.list.length > 0 && (
            <ToolButton
              pressed={false}
              onClick={annotations.clear}
              label="Clear all annotations"
            >
              <Trash2 />
            </ToolButton>
          )}
        </>
      )}
    </>
  )
}

function ToolButton({
  pressed,
  onClick,
  label,
  shortcut,
  big,
  children,
}: {
  pressed: boolean
  onClick: () => void
  label: string
  shortcut?: string
  /** One of the bottom bar's tools, of which one is in hand. */
  big?: boolean
  children: React.ReactNode
}) {
  return (
    <Button
      // The tool in hand is filled; a view switch that's on is only tinted.
      variant={!pressed ? "ghost" : big ? "default" : "secondary"}
      size="icon"
      aria-label={label}
      aria-pressed={pressed}
      title={shortcut ? `${label} (${shortcut})` : label}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

// Layers hidden from the Layers panel stay in the page (so Layers lists
// them) but aren't drawn.
const HIDDEN_CSS = `[data-canvas-hidden] { display: none !important; }`

// Every tagged preview element outlined, so the structure shows through.
const XRAY_CSS = `
[data-canvas-item] [data-src], [data-canvas-copy] [data-src] {
  outline: 1px solid color-mix(in oklab, var(--foreground) 50%, transparent);
  outline-offset: -1px;
}`

"use client"

import {
  ArrowUpToLine,
  PenLine,
  Redo2,
  Scan,
  SquareDashed,
  Undo2,
} from "lucide-react"
import * as React from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Toggle } from "@/components/ui/toggle"
import { cn } from "@/lib/utils"

import { AlignRow } from "./align-row"
import { ChangesView } from "./changes-view"
import { applyControl } from "./apply-control"
import { CONTROLS, SECTIONS, SPLIT_GROUPS } from "./controls"
import { editor, layerLabel, peersOf, shortSrc, srcOf } from "./editor-store"
import { ExportSection } from "./export-section"
import { ImageSection } from "./image-section"
import { ComponentPartSection, InstanceSection } from "./instance-section"
import { isComponentPart, isInstance } from "./instances"
import { usePlacedLayer } from "./nesting"
import { hasOwnText, ownText } from "./own-text"
import { Section, TokenSelect } from "./panel-fields"
import {
  AUTO_CONTROLS,
  FramePresetList,
  hasAutoLayout,
  PlacedExtras,
} from "./placed-extras"
import { PositionSize } from "./position-size"
import { startTextEdit } from "./text-edit"
import { texts } from "./texts-store"
import { panelTop, rightPanelShown, tools } from "./tools-store"

export function PropertiesPanel({
  className,
  style,
}: {
  className?: string
  /** Over the panel's own placement (its top follows the canvas toolbar). */
  style?: React.CSSProperties
}) {
  // Its top follows the toolbar (panelTop), which moves with the window size.
  React.useSyncExternalStore(tools.subscribe, tools.getVersion, () => 0)
  // Position & size reads shapes and canvas texts from their stores, and
  // the controls read the page after a frame changes (auto layout).
  usePlacedLayer()
  React.useSyncExternalStore(texts.subscribe, texts.getVersion, () => 0)
  const changes = editor.changes()
  // A window too narrow for both side panels shows the open one only.
  if (!rightPanelShown(true)) return null

  return (
    <aside
      aria-label="Edit properties"
      className={cn(
        "fixed bottom-16 z-50 flex w-80 flex-col overflow-hidden rounded-lg border border-border bg-background text-foreground shadow-md",
        className
      )}
      style={{ top: panelTop(true), right: 12, ...style }}
    >
      <Tabs defaultValue="properties" className="min-h-0 flex-1 gap-0">
        <header className="flex items-center gap-1 border-b border-border px-2 py-1.5">
          <TabsList>
            <TabsTrigger value="properties">Properties</TabsTrigger>
            <TabsTrigger value="changes">
              Changes
              {changes.length > 0 && (
                <Badge variant="secondary">{changes.length}</Badge>
              )}
            </TabsTrigger>
          </TabsList>
          <span className="flex-1" />
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Undo"
            title="Undo (⌘Z)"
            disabled={!editor.canUndo}
            onClick={() => editor.undo()}
          >
            <Undo2 />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Redo"
            title="Redo (⇧⌘Z)"
            disabled={!editor.canRedo}
            onClick={() => editor.redo()}
          >
            <Redo2 />
          </Button>
        </header>

        <TabsContent value="properties" className="flex min-h-0 flex-col">
          <PropertiesView />
        </TabsContent>
        <TabsContent value="changes" className="flex min-h-0 flex-col">
          <ChangesView changes={changes} />
        </TabsContent>
      </Tabs>
    </aside>
  )
}

function PropertiesView() {
  // Which of padding, radius and stroke show each side on its own (unset: when they differ).
  const [splitOpen, setSplitOpen] = React.useState<Record<string, boolean>>({})
  const els = editor.live()
  const el = els[0]
  if (!el) {
    if (tools.designTool === "frame") return <FramePresetList />
    return (
      <p className="text-xs p-3 text-muted-foreground">
        Click anything in a preview to select it, or double-click text to type
        over it. Shift-click adds to the selection; Shift+Enter selects the
        parent.
      </p>
    )
  }
  const cs = getComputedStyle(el)
  const peers = peersOf(el).length
  const isImage = el.hasAttribute("data-canvas-image")
  const auto = hasAutoLayout(el)
  const isComponent = el.hasAttribute("data-canvas-component")
  // A component the card's code uses is edited by its props too, and a
  // component's insides (a components/ui line) not at all.
  const part = !isComponent && isComponentPart(el)
  const instance = !isComponent && !part && isInstance(el)
  const hasText = hasOwnText(el) || el.hasAttribute("data-canvas-text")
  // An image's look is its own section; of the shared controls it keeps
  // the fill (shows behind Contain) and the border.
  const groupOf = (name: string) =>
    SPLIT_GROUPS.find(
      (g) =>
        (g.combined as readonly string[]).includes(name) ||
        (g.sides as readonly string[]).includes(name)
    )
  const isSplit = (g: (typeof SPLIT_GROUPS)[number]) =>
    splitOpen[g.id] ??
    new Set(
      g.sides.map(
        (n) => CONTROLS.find((c) => c.control === n)!.read(el, cs).custom
      )
    ).size > 1
  const visible = CONTROLS.filter(
    (c) =>
      // The combined controls, or each side's — never both.
      (() => {
        const g = groupOf(c.control)
        return !g || (c.sides ? !isSplit(g) : isSplit(g))
      })() &&
      (!c.show || c.show(cs, el)) &&
      (!isImage || c.section === "Fill" || c.section === "Stroke") &&
      // Text controls only where there's text, as Figma shows them.
      (c.section !== "Text" || hasText) &&
      // An auto layout frame has its own Layout section.
      !(auto && AUTO_CONTROLS.includes(c.control)) &&
      // A component's look is its props (below); it keeps opacity.
      (!(isComponent || instance) || c.control === "opacity") &&
      !part
  )

  return (
    <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-3">
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-medium">
            {els.length > 1
              ? `${els.length} elements`
              : (layerLabel(el) ??
                `<${(instance && el.getAttribute("data-layer")) || el.tagName.toLowerCase()}>`)}
          </span>
          <span
            className="text-xs truncate text-muted-foreground"
            title={srcOf(el)}
          >
            {shortSrc(srcOf(el))}
            {peers > 1 && ` · changes ${peers} elements`}
          </span>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Select parent"
          title="Select parent (⇧Enter)"
          onClick={() => editor.selectRelative("parent")}
        >
          <ArrowUpToLine />
        </Button>
      </div>

      <AlignRow />

      {isImage ? (
        <ImageSection el={el} cs={cs} />
      ) : (
        !instance && !part && <PositionSize el={el} />
      )}

      <PlacedExtras el={el} />
      {instance && <InstanceSection el={el} />}
      {part && <ComponentPartSection el={el} />}

      {SECTIONS.map((section) => {
        const controls = visible.filter((c) => c.section === section)
        if (!controls.length) return null
        return (
          <Section key={section} title={section}>
            {controls.map((c) => {
              const reading = c.read(el, cs)
              const g = groupOf(c.control)
              const open = !!g && isSplit(g)
              // The toggle sits with the first row of its group.
              const toggle =
                g && c.control === (open ? g.sides[0] : g.combined[0]) ? (
                  <Toggle
                    pressed={open}
                    aria-label={g.toggle}
                    title={g.toggle}
                    onPressedChange={(on) =>
                      setSplitOpen({ ...splitOpen, [g.id]: on })
                    }
                    className="size-8 shrink-0 px-0"
                  >
                    {g.id === "radius" ? (
                      <Scan aria-hidden />
                    ) : (
                      <SquareDashed aria-hidden />
                    )}
                  </Toggle>
                ) : g ? (
                  // Keeps the group's fields in line with its first.
                  <span aria-hidden className="size-8 shrink-0" />
                ) : null
              return (
                <TokenSelect
                  key={c.control}
                  label={c.label}
                  value={reading.id}
                  custom={reading.custom}
                  groups={c.groups}
                  kind={c.custom}
                  action={toggle}
                  onChange={(id) => applyControl(c, id)}
                />
              )
            })}
          </Section>
        )
      })}

      {hasOwnText(el) && !part && !el.closest("[data-canvas-copy]") && (
        <Section title="Content">
          <div className="flex items-center gap-2">
            <span
              className="text-sm min-w-0 flex-1 truncate"
              title={ownText(el)}
            >
              {ownText(el)}
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => startTextEdit(el)}
              title="Or double-click the text"
            >
              <PenLine />
              Edit text
            </Button>
          </div>
        </Section>
      )}

      <ExportSection />
    </div>
  )
}

"use client"

// The properties panel's Changes tab: every recorded edit by source line,
// with revert, Reset all, Copy (the Markdown export) and, in local dev, Save
// into canvas-changes/ in the repo (with any images as files beside it).

import { ClipboardCopy, FileDown, RotateCcw } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"

import { annotations } from "./annotations-store"
import { editor, shortSrc, type ChangeRecord } from "./editor-store"
import { components } from "./components-store"
import { assetName, exportMarkdown } from "./export"
import { imports } from "./imports-store"
import { fillImages, shapes } from "./shapes-store"
import { texts } from "./texts-store"
import { images } from "./images-store"

// Save writes into the repo through a dev-only route; deployed builds (no
// repo to write to) keep Copy.
const CAN_SAVE = process.env.NODE_ENV === "development"

/** How many layers made on the canvas there are (shapes, texts, images, references, components). */
function usePlacedCount() {
  for (const store of [shapes, texts, images, imports, components])
    // eslint-disable-next-line react-hooks/rules-of-hooks -- the same five stores, in the same order, every render
    React.useSyncExternalStore(store.subscribe, store.getVersion, () => 0)
  return (
    shapes.list.length +
    texts.list.length +
    images.list.length +
    imports.list.length +
    components.list.length
  )
}

export function ChangesView({ changes }: { changes: ChangeRecord[] }) {
  const [status, setStatus] = React.useState<string | null>(null)
  const [fallback, setFallback] = React.useState<string | null>(null)
  const stale = editor.stale
  // New layers are exported too, with or without any style edit on them.
  const placed = usePlacedCount()
  const lines = new Map<string, ChangeRecord[]>()
  for (const c of changes) lines.set(c.src, [...(lines.get(c.src) ?? []), c])

  const copy = async () => {
    const md = exportMarkdown(changes, stale, annotations.list)
    try {
      await navigator.clipboard.writeText(md)
      setFallback(null)
      setStatus("Copied — paste it to Claude")
    } catch {
      setFallback(md)
      setStatus("Couldn’t copy — select the text below")
    }
  }
  const save = async () => {
    setStatus("Saving…")
    try {
      // Image files first, so the change list can point at them; any that
      // don't save are named in the status rather than silently missing.
      const failed: string[] = []
      const pictures = [
        ...images.list.map((img) => ({ id: img.id, name: img.name })),
        ...fillImages().map((f) => ({ id: f.file, name: f.name })),
      ]
      for (const img of pictures) {
        const blob = await images.blobOf(img.id)
        if (!blob) continue
        const up = await fetch(
          `/api/canvas-changes/asset?name=${encodeURIComponent(assetName(img.id, img.name))}`,
          {
            method: "POST",
            headers: {
              "Content-Type": blob.type || "application/octet-stream",
            },
            body: blob,
          }
        )
        if (!up.ok) failed.push(img.name)
      }
      const res = await fetch("/api/canvas-changes", {
        method: "POST",
        headers: { "Content-Type": "text/markdown" },
        body: exportMarkdown(changes, stale, annotations.list),
      })
      const json = (await res.json()) as { path?: string; error?: string }
      const missing = failed.length
        ? ` — but ${failed.length} image${failed.length > 1 ? "s" : ""} didn’t save (${failed.join(", ")})`
        : ""
      setStatus(
        res.ok && json.path
          ? `Saved to ${json.path}${missing}. In Claude Code, run /apply-canvas-changes.`
          : (json.error ?? "Couldn’t save")
      )
    } catch {
      setStatus("Couldn’t save — is the dev server running?")
    }
  }

  return (
    <>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-3">
        {!changes.length && !stale.length && (
          <p className="type-small text-muted-foreground">
            No changes yet. Edits you make show up here, survive a reload and
            export as instructions for Claude.
          </p>
        )}
        {[...lines].map(([src, records]) => (
          <section key={src} className="flex flex-col gap-1.5">
            <h3 className="type-label-sm truncate" title={src}>
              {`<${records[0]!.tag}>`} · {shortSrc(src)}
            </h3>
            {records.map((r) => (
              <div key={r.control} className="flex items-start gap-2">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="type-small text-muted-foreground">
                    {r.label}
                  </span>
                  <span className="type-body-compact break-words">
                    {r.text !== undefined ? `“${r.from}”` : r.from} →{" "}
                    <span className="text-foreground">
                      {r.text !== undefined ? `“${r.to}”` : r.to}
                    </span>
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Revert ${r.label}`}
                  title="Revert"
                  onClick={() => editor.revert(r)}
                >
                  <RotateCcw />
                </Button>
              </div>
            ))}
          </section>
        ))}
        {stale.length > 0 && (
          <section className="flex flex-col gap-1.5 rounded-lg border border-border p-2">
            <h3 className="type-label-sm">
              Not found in the code ({stale.length})
            </h3>
            <p className="type-small text-muted-foreground">
              Saved edits whose line has moved or changed. They stay in the
              export, marked, until you clear them.
            </p>
            <Button
              variant="ghost"
              size="sm"
              className="self-start"
              onClick={() => editor.clearStale()}
            >
              Clear
            </Button>
          </section>
        )}
        {fallback && (
          <textarea
            readOnly
            value={fallback}
            aria-label="Exported changes"
            className="type-small h-40 w-full rounded-md border border-border bg-background p-2"
            onFocus={(e) => e.currentTarget.select()}
          />
        )}
      </div>
      <footer className="flex flex-col gap-2 border-t border-border p-2">
        {status && (
          <p
            role="status"
            className="type-small truncate px-1 text-muted-foreground"
            title={status}
          >
            {status}
          </p>
        )}
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Reset all"
            title="Reset all"
            disabled={!changes.length}
            onClick={() => editor.resetAll()}
          >
            <RotateCcw />
          </Button>
          <span className="flex-1" />
          <Button
            variant="secondary"
            size="sm"
            disabled={
              !changes.length &&
              !stale.length &&
              !annotations.list.length &&
              !placed
            }
            onClick={copy}
          >
            <ClipboardCopy />
            Copy
          </Button>
          {CAN_SAVE && (
            <Button
              size="sm"
              disabled={
                !changes.length &&
                !stale.length &&
                !annotations.list.length &&
                !placed
              }
              onClick={save}
            >
              <FileDown />
              Save
            </Button>
          )}
        </div>
      </footer>
    </>
  )
}

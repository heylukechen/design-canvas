"use client"

// The Pages block at the top of Layers, as in Figma: the canvas's pages,
// the current one marked. Click to switch (the app reloads onto that page),
// double-click to rename, + to add one, the ⋯ menu to rename, duplicate or
// delete. Deleting asks first: it takes everything on the page with it.

import { Copy, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react"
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
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

import { type Page, pages } from "../pages-store"
import { notify } from "./notice"

export function PagesView() {
  React.useSyncExternalStore(pages.subscribe, pages.getVersion, () => 0)
  const [renaming, setRenaming] = React.useState<string | null>(null)
  const [deleting, setDeleting] = React.useState<Page | null>(null)
  const current = pages.current

  const rename = (id: string, value: string) => {
    pages.rename(id, value)
    setRenaming(null)
  }
  const add = () => {
    const id = pages.add()
    if (id) pages.switchTo(id)
    else notify("A canvas holds up to 30 pages. Delete some to add more.")
  }

  return (
    <div className="flex shrink-0 flex-col gap-1 border-b border-border px-2 py-2">
      <div className="flex items-center justify-between pl-1.5">
        <h3 className="type-overline text-muted-foreground">Pages</h3>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Add page"
          title="Add page"
          onClick={add}
        >
          <Plus />
        </Button>
      </div>
      <div
        role="list"
        aria-label="Pages"
        className="flex max-h-32 flex-col gap-px overflow-auto"
      >
        {pages.list.map((p) => (
          <div
            key={p.id}
            role="listitem"
            aria-current={p.id === current.id ? "page" : undefined}
            className={cn(
              "group/page type-small flex h-8 shrink-0 items-center gap-1 rounded-md pr-1 pl-2 select-none",
              p.id === current.id
                ? "bg-brand-tint text-brand-tint-ink"
                : "cursor-default hover:bg-muted"
            )}
            onDoubleClick={() => setRenaming(p.id)}
          >
            {renaming === p.id ? (
              <input
                autoFocus
                defaultValue={p.name}
                aria-label="Page name"
                maxLength={60}
                onFocus={(e) => e.currentTarget.select()}
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onBlur={(e) => rename(p.id, e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") rename(p.id, e.currentTarget.value)
                  if (e.key === "Escape") setRenaming(null)
                }}
                className="type-small h-6 min-w-0 flex-1 rounded-sm bg-background px-1 text-foreground ring-1 ring-brand-from outline-none"
              />
            ) : (
              <button
                type="button"
                aria-current={p.id === current.id ? "page" : undefined}
                onClick={() => pages.switchTo(p.id)}
                className="h-8 min-w-0 flex-1 cursor-default truncate rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                {p.name}
              </button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`${p.name} options`}
                  className="size-6 opacity-0 group-hover/page:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
                  onClick={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-40">
                <DropdownMenuItem onSelect={() => setRenaming(p.id)}>
                  <Pencil />
                  Rename
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => {
                    if (!pages.duplicate(p.id))
                      notify("A canvas holds up to 30 pages.")
                  }}
                >
                  <Copy />
                  Duplicate
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  disabled={pages.list.length < 2}
                  onSelect={() => setDeleting(p)}
                >
                  <Trash2 />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ))}
      </div>
      <AlertDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleting?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Everything on this page goes with it — its layers, edits, notes
              and view. This can’t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (deleting && pages.remove(deleting.id))
                  window.location.reload()
                setDeleting(null)
              }}
            >
              Delete page
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

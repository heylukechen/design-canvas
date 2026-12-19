"use client"

// "Swap component" in a placed component's panel: a popover of the library as
// the Assets tab shows it — each entry drawn live — but with the props this
// component has carried over, so you see what you'd get. Pick one to swap.

import { ArrowLeftRight, Search } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { cn } from "@/lib/utils"

import { LIBRARY, libraryEntry, swapProps, withDefaults } from "../library"
import { swapComponent } from "./canvas-components"

const GROUPS = ["Atoms", "Molecules", "Organisms"] as const

export function SwapPicker({
  id,
  kind,
  props,
}: {
  id: string
  kind: string
  props: Record<string, string | boolean>
}) {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const current = libraryEntry(kind)
  const q = query.trim().toLowerCase()

  const pick = (to: string) => {
    swapComponent(id, to)
    setOpen(false)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) setQuery("")
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-between"
          aria-label="Swap component"
        >
          <span className="flex items-center gap-1.5">
            <ArrowLeftRight />
            Swap component
          </span>
          <span className="text-muted-foreground">{current?.name}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="left"
        align="start"
        className="flex max-h-[min(30rem,70vh)] w-80 flex-col gap-0 p-0"
      >
        <label className="m-2 flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-border px-2 focus-within:ring-2 focus-within:ring-ring/50">
          <Search
            className="size-3.5 shrink-0 text-muted-foreground"
            aria-hidden
          />
          <input
            autoFocus
            type="search"
            value={query}
            placeholder="Search components"
            aria-label="Search components to swap to"
            onChange={(e) => setQuery(e.target.value)}
            className="type-small min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
          />
        </label>
        <div className="flex flex-1 flex-col gap-3 overflow-auto px-2 pb-2">
          {GROUPS.map((group) => {
            const entries = LIBRARY.filter(
              (e) =>
                e.group === group && (!q || e.name.toLowerCase().includes(q))
            )
            if (!entries.length) return null
            return (
              <section key={group} className="flex flex-col gap-1.5">
                <h3 className="type-overline pl-1 text-muted-foreground">
                  {group}
                </h3>
                {entries.map((e) => {
                  const here = e.id === kind
                  return (
                    // A div, not a button: the preview can be a button itself.
                    <div
                      key={e.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Swap to ${e.name}`}
                      aria-current={here || undefined}
                      onClick={() => !here && pick(e.id)}
                      onKeyDown={(ev) => {
                        if ((ev.key === "Enter" || ev.key === " ") && !here) {
                          ev.preventDefault()
                          pick(e.id)
                        }
                      }}
                      className={cn(
                        "flex cursor-default flex-col gap-1 rounded-md border border-border p-2 outline-none select-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50",
                        here && "border-brand-solid bg-muted"
                      )}
                    >
                      <span
                        aria-hidden
                        inert
                        className="pointer-events-none flex h-12 items-center overflow-hidden"
                      >
                        <span className="origin-left scale-75">
                          {e.render(
                            withDefaults(e, swapProps(current, e, props))
                          )}
                        </span>
                      </span>
                      <span className="type-label-sm flex justify-between">
                        {e.name}
                        {here && (
                          <span className="text-muted-foreground">Current</span>
                        )}
                      </span>
                    </div>
                  )
                })}
              </section>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}

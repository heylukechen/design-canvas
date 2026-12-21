"use client"

// The panel for a component a card's code uses: its props, as a component
// placed from Assets has, rather than style controls. One the library doesn't
// describe shows its props as the code sets them, to read.

import * as React from "react"

import { Checkbox } from "@/components/ui/checkbox"

import { LIBRARY, type PropDef } from "../library"
import { editor, srcOf } from "./editor-store"
import { callOf, codeValue, type PropValue, shownProps } from "./instances"
import { Section, TokenSelect } from "./panel-fields"
import { PropText } from "./placed-extras"

const Note = ({ children }: { children: React.ReactNode }) => (
  <span className="type-small text-muted-foreground">{children}</span>
)

export function InstanceSection({ el }: { el: HTMLElement }) {
  const name = el.getAttribute("data-layer") ?? "Component"
  const call = callOf(el)
  const entry = call
    ? LIBRARY.find((e) => e.instance?.of === call.type)
    : undefined

  const defs = entry?.instance
    ? entry.props.filter((d) => entry.instance!.props.includes(d.name))
    : []

  if (!call || !defs.length) {
    const shown = call ? shownProps(call.props) : []
    return (
      <Section title={entry?.name ?? name}>
        {shown.map(([prop, value]) => (
          <div
            key={prop}
            className="grid grid-cols-[72px_1fr] items-center gap-2"
          >
            <span className="type-small truncate text-muted-foreground">
              {prop}
            </span>
            <span className="type-small truncate" title={value}>
              {value}
            </span>
          </div>
        ))}
        <Note>
          {entry
            ? `From ${entry.importFrom}. The canvas has no fields for its props yet, so leave a note for a change (Annotate).`
            : "A component: its look comes from its props in the code. The canvas changes the props of library components only, so leave a note for this one (Annotate)."}
        </Note>
      </Section>
    )
  }
  const src = srcOf(el)
  const edits = new Map(
    editor
      .changes()
      .filter((r) => r.src === src && r.prop)
      .map((r) => [r.prop!.name, r.prop!.value])
  )
  // Each element's value in the code (a line in a list can differ per item).
  const base =
    (def: PropDef) =>
    (e: HTMLElement): PropValue => {
      const v = codeValue(callOf(e)?.props ?? {}, def.name)
      return v !== undefined && typeof v === typeof def.default
        ? v
        : def.default
    }
  const set = (def: PropDef, value: PropValue) =>
    editor.applyProp({ name: def.name, label: def.label, value }, base(def))

  return (
    <Section title={entry!.name}>
      {defs.map((def) => {
        const value = edits.get(def.name) ?? base(def)(el)
        if (def.type === "enum")
          return (
            <TokenSelect
              key={def.name}
              label={def.label}
              value={String(value)}
              custom=""
              groups={[
                {
                  label: def.label,
                  items: def.options.map((o) => ({ id: o, label: o })),
                },
              ]}
              onChange={(id) => set(def, id)}
            />
          )
        if (def.type === "boolean")
          return (
            <label
              key={def.name}
              className="type-small flex items-center gap-2"
            >
              <Checkbox
                checked={value === true}
                onCheckedChange={(v) => set(def, v === true)}
              />
              {def.label}
            </label>
          )
        return (
          <PropText
            key={def.name}
            label={def.label}
            value={String(value)}
            onCommit={(v) => set(def, v)}
          />
        )
      })}
      <Note>
        From {entry!.importFrom}. This changes the props on this line, not the
        component.
      </Note>
    </Section>
  )
}

/** Inside a component: anything changed here would change every use. */
export function ComponentPartSection({ el }: { el: HTMLElement }) {
  return (
    <Section title="Part of a component">
      <Note>
        Written in {srcOf(el).split(":")[0]}, so a change here would change
        every use of it. Select the component (⇧Enter) and change its props.
      </Note>
    </Section>
  )
}

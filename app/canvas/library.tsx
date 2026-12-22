// The shadcn/ui components the canvas can place (the Assets tab). Each is a
// real component from components/ui, rendered with props the panel changes,
// and says how to write it as JSX for the export. Only variants and props
// that exist in the component's source are listed — check them there before
// adding one.
//
// Render with static content only: nothing here makes a request or writes.

import * as React from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination"
import { Progress } from "@/components/ui/progress"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Select, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

import {
  APP_COMPONENTS,
  type AppComponent,
  type AppProp,
} from "./app-components"

export type PropValue = string | boolean
export type Props = Record<string, PropValue>

export type PropDef =
  | {
      name: string
      label: string
      type: "enum"
      options: string[]
      default: string
    }
  | { name: string; label: string; type: "text"; default: string }
  | { name: string; label: string; type: "boolean"; default: boolean }

/** The Assets tab's headings, in order. */
export const GROUPS = ["Your app", "Atoms", "Molecules", "Organisms"] as const
type Group = (typeof GROUPS)[number]

export type LibraryEntry = {
  /** Stable: components saved on the canvas name it. */
  id: string
  /** What Layers and the Assets tab call it (capitalised: an instance). */
  name: string
  group: Group
  importFrom: string
  props: PropDef[]
  render: (p: Props) => React.ReactNode
  /** The JSX that makes this, for the export. */
  jsx: (this: LibraryEntry, p: Props) => string
  /**
   * The component itself, and which of `props` it takes by that name, so a
   * card's own <Button variant="…"> gets the same fields in the panel.
   */
  instance?: { of: React.ElementType; props: string[] }
}

const text = (name: string, label: string, def: string): PropDef => ({
  name,
  label,
  type: "text",
  default: def,
})
const flag = (name: string, label: string, def = false): PropDef => ({
  name,
  label,
  type: "boolean",
  default: def,
})
const pick = (
  name: string,
  label: string,
  options: string[],
  def: string
): PropDef => ({ name, label, type: "enum", options, default: def })

/** A prop's value, or its default. */
export const valueOf = (def: PropDef, p: Props): PropValue => {
  const v = p[def.name]
  return v === undefined || typeof v !== typeof def.default ? def.default : v
}

/** The props with every default filled in (and any that don't fit dropped). */
export function withDefaults(entry: LibraryEntry, p: Props): Props {
  return Object.fromEntries(entry.props.map((d) => [d.name, valueOf(d, p)]))
}

/** `name="value"` for each prop that isn't its default, as JSX attributes. */
function attrs(entry: LibraryEntry, p: Props, skip: string[] = []) {
  return entry.props
    .filter((d) => !skip.includes(d.name) && valueOf(d, p) !== d.default)
    .map((d) => {
      const v = valueOf(d, p)
      return typeof v === "boolean"
        ? v
          ? ` ${d.name}`
          : ` ${d.name}={false}`
        : ` ${d.name}="${v}"`
    })
    .join("")
}

const list = (s: string) =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)

/** "a, b; c, d" as rows of cells. */
const rowsOf = (s: string) =>
  s
    .split(";")
    .map(list)
    .filter((r) => r.length)

const BUTTON_VARIANTS = [
  "default",
  "secondary",
  "outline",
  "ghost",
  "destructive",
  "link",
]
const BADGE_VARIANTS = [
  "default",
  "secondary",
  "outline",
  "ghost",
  "destructive",
  "link",
]

const STOCK: LibraryEntry[] = [
  // ——— Atoms
  {
    id: "button",
    name: "Button",
    group: "Atoms",
    importFrom: "@/components/ui/button",
    props: [
      text("label", "Label", "Button"),
      pick("variant", "Variant", BUTTON_VARIANTS, "default"),
      pick("size", "Size", ["xs", "sm", "default", "lg"], "default"),
      flag("disabled", "Disabled"),
    ],
    render: (p) => (
      <Button
        variant={p.variant as "default"}
        size={p.size as "default"}
        disabled={!!p.disabled}
      >
        {String(p.label)}
      </Button>
    ),
    jsx(p) {
      return `<Button${attrs(this, p, ["label"])}>${p.label}</Button>`
    },
    instance: { of: Button, props: ["variant", "size", "disabled"] },
  },
  {
    id: "badge",
    name: "Badge",
    group: "Atoms",
    importFrom: "@/components/ui/badge",
    props: [
      text("label", "Label", "Badge"),
      pick("variant", "Variant", BADGE_VARIANTS, "default"),
    ],
    render: (p) => (
      <Badge variant={p.variant as "default"}>{String(p.label)}</Badge>
    ),
    jsx(p) {
      return `<Badge${attrs(this, p, ["label"])}>${p.label}</Badge>`
    },
    instance: { of: Badge, props: ["variant"] },
  },
  {
    id: "input",
    name: "Input",
    group: "Atoms",
    importFrom: "@/components/ui/input",
    props: [
      text("value", "Value", ""),
      text("placeholder", "Placeholder", "Placeholder"),
      flag("disabled", "Disabled"),
      flag("invalid", "Invalid"),
    ],
    render: (p) => (
      <Input
        readOnly
        className="w-60"
        value={String(p.value)}
        placeholder={String(p.placeholder)}
        disabled={!!p.disabled}
        aria-invalid={!!p.invalid || undefined}
      />
    ),
    jsx(p) {
      return `<Input${p.value ? ` defaultValue="${p.value}"` : ""} placeholder="${p.placeholder}"${p.disabled ? " disabled" : ""}${p.invalid ? " aria-invalid" : ""} />`
    },
    instance: { of: Input, props: ["placeholder", "disabled"] },
  },
  {
    id: "textarea",
    name: "Textarea",
    group: "Atoms",
    importFrom: "@/components/ui/textarea",
    props: [
      text("value", "Value", ""),
      text("placeholder", "Placeholder", "Write something…"),
      flag("disabled", "Disabled"),
    ],
    render: (p) => (
      <Textarea
        readOnly
        className="w-60"
        value={String(p.value)}
        placeholder={String(p.placeholder)}
        disabled={!!p.disabled}
      />
    ),
    jsx(p) {
      return `<Textarea${p.value ? ` defaultValue="${p.value}"` : ""} placeholder="${p.placeholder}"${p.disabled ? " disabled" : ""} />`
    },
    instance: { of: Textarea, props: ["placeholder", "disabled"] },
  },
  {
    id: "checkbox",
    name: "Checkbox",
    group: "Atoms",
    importFrom: "@/components/ui/checkbox",
    props: [flag("checked", "Checked"), flag("disabled", "Disabled")],
    render: (p) => <Checkbox checked={!!p.checked} disabled={!!p.disabled} />,
    jsx(p) {
      return `<Checkbox${p.checked ? " defaultChecked" : ""}${p.disabled ? " disabled" : ""} />`
    },
    instance: { of: Checkbox, props: ["disabled"] },
  },
  {
    id: "switch",
    name: "Switch",
    group: "Atoms",
    importFrom: "@/components/ui/switch",
    props: [flag("checked", "On"), flag("disabled", "Disabled")],
    render: (p) => <Switch checked={!!p.checked} disabled={!!p.disabled} />,
    jsx(p) {
      return `<Switch${p.checked ? " defaultChecked" : ""}${p.disabled ? " disabled" : ""} />`
    },
    instance: { of: Switch, props: ["disabled"] },
  },
  {
    id: "avatar",
    name: "Avatar",
    group: "Atoms",
    importFrom: "@/components/ui/avatar",
    props: [
      text("initials", "Initials", "AB"),
      pick("size", "Size", ["sm", "default", "lg"], "default"),
    ],
    render: (p) => (
      <Avatar size={p.size as "default"}>
        <AvatarFallback>{String(p.initials)}</AvatarFallback>
      </Avatar>
    ),
    jsx(p) {
      return `<Avatar${attrs(this, p, ["initials"])}><AvatarFallback>${p.initials}</AvatarFallback></Avatar>`
    },
    instance: { of: Avatar, props: ["size"] },
  },
  {
    id: "progress",
    name: "Progress",
    group: "Atoms",
    importFrom: "@/components/ui/progress",
    props: [
      pick("value", "Value", ["10", "25", "50", "75", "90", "100"], "50"),
    ],
    render: (p) => <Progress className="w-60" value={Number(p.value)} />,
    jsx(p) {
      return `<Progress value={${p.value}} />`
    },
    // Its value is a number in code: shown, not changed.
    instance: { of: Progress, props: [] },
  },
  {
    id: "separator",
    name: "Separator",
    group: "Atoms",
    importFrom: "@/components/ui/separator",
    props: [
      pick(
        "orientation",
        "Direction",
        ["horizontal", "vertical"],
        "horizontal"
      ),
    ],
    render: (p) =>
      p.orientation === "vertical" ? (
        <Separator orientation="vertical" className="h-12" />
      ) : (
        <Separator className="w-60" />
      ),
    jsx(p) {
      return p.orientation === "vertical"
        ? `<Separator orientation="vertical" />`
        : `<Separator />`
    },
    instance: { of: Separator, props: ["orientation"] },
  },
  {
    id: "label",
    name: "Label",
    group: "Atoms",
    importFrom: "@/components/ui/label",
    props: [text("label", "Text", "Full name")],
    render: (p) => <Label>{String(p.label)}</Label>,
    jsx(p) {
      return `<Label>${p.label}</Label>`
    },
  },
  {
    id: "radio-group",
    name: "Radio group",
    group: "Atoms",
    importFrom: "@/components/ui/radio-group",
    props: [
      text("items", "Options (comma-separated)", "Monthly, Yearly"),
      text("active", "Selected", "Monthly"),
    ],
    render: (p) => (
      <RadioGroup value={String(p.active)}>
        {list(String(p.items)).map((i) => (
          <label key={i} className="flex items-center gap-2 text-sm">
            <RadioGroupItem value={i} />
            {i}
          </label>
        ))}
      </RadioGroup>
    ),
    jsx(p) {
      return `<RadioGroup defaultValue="${p.active}">${list(String(p.items))
        .map(
          (i) =>
            `<label className="flex items-center gap-2"><RadioGroupItem value="${i}" />${i}</label>`
        )
        .join("")}</RadioGroup>`
    },
  },
  {
    id: "toggle-group",
    name: "Toggle group",
    group: "Atoms",
    importFrom: "@/components/ui/toggle-group",
    props: [
      text("items", "Items (comma-separated)", "List, Grid, Board"),
      text("active", "On", "List"),
    ],
    render: (p) => (
      <ToggleGroup type="single" value={String(p.active)}>
        {list(String(p.items)).map((i) => (
          <ToggleGroupItem key={i} value={i}>
            {i}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    ),
    jsx(p) {
      return `<ToggleGroup type="single" defaultValue="${p.active}">${list(
        String(p.items)
      )
        .map((i) => `<ToggleGroupItem value="${i}">${i}</ToggleGroupItem>`)
        .join("")}</ToggleGroup>`
    },
  },
  {
    id: "skeleton",
    name: "Skeleton",
    group: "Atoms",
    importFrom: "@/components/ui/skeleton",
    props: [pick("shape", "Shape", ["line", "block", "circle"], "line")],
    render: (p) =>
      p.shape === "circle" ? (
        <Skeleton className="size-10 rounded-full" />
      ) : p.shape === "block" ? (
        <Skeleton className="h-24 w-60" />
      ) : (
        <Skeleton className="h-4 w-60" />
      ),
    jsx(p) {
      return p.shape === "circle"
        ? `<Skeleton className="size-10 rounded-full" />`
        : p.shape === "block"
          ? `<Skeleton className="h-24 w-60" />`
          : `<Skeleton className="h-4 w-60" />`
    },
  },
  // ——— Molecules
  {
    id: "alert",
    name: "Alert",
    group: "Molecules",
    importFrom: "@/components/ui/alert",
    props: [
      pick("variant", "Variant", ["default", "destructive"], "default"),
      text("title", "Title", "Heads up"),
      text("description", "Description", "Something you should know."),
    ],
    render: (p) => (
      <Alert variant={p.variant as "default"} className="w-80">
        <AlertTitle>{String(p.title)}</AlertTitle>
        <AlertDescription>{String(p.description)}</AlertDescription>
      </Alert>
    ),
    jsx(p) {
      return `<Alert${attrs(this, p, ["title", "description"])}><AlertTitle>${p.title}</AlertTitle><AlertDescription>${p.description}</AlertDescription></Alert>`
    },
    instance: { of: Alert, props: ["variant"] },
  },
  {
    id: "tabs",
    name: "Tabs",
    group: "Molecules",
    importFrom: "@/components/ui/tabs",
    props: [
      text("items", "Items (comma-separated)", "Overview, Members, Billing"),
      text("active", "Active", "Overview"),
    ],
    render: (p) => (
      <Tabs value={String(p.active)} className="w-96">
        <TabsList>
          {list(String(p.items)).map((i) => (
            <TabsTrigger key={i} value={i}>
              {i}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
    ),
    jsx(p) {
      return `<Tabs defaultValue="${p.active}"><TabsList>${list(String(p.items))
        .map((i) => `<TabsTrigger value="${i}">${i}</TabsTrigger>`)
        .join("")}</TabsList></Tabs>`
    },
  },
  {
    id: "card",
    name: "Card",
    group: "Molecules",
    importFrom: "@/components/ui/card",
    props: [
      text("title", "Title", "Card title"),
      text("description", "Description", "A line about what's in the card."),
      pick("size", "Size", ["default", "sm"], "default"),
    ],
    render: (p) => (
      <Card size={p.size as "default"} className="w-72">
        <CardHeader>
          <CardTitle>{String(p.title)}</CardTitle>
          <CardDescription>{String(p.description)}</CardDescription>
        </CardHeader>
      </Card>
    ),
    jsx(p) {
      return `<Card${attrs(this, p, ["title", "description"])}><CardHeader><CardTitle>${p.title}</CardTitle><CardDescription>${p.description}</CardDescription></CardHeader></Card>`
    },
    instance: { of: Card, props: ["size"] },
  },
  {
    id: "breadcrumb",
    name: "Breadcrumb",
    group: "Molecules",
    importFrom: "@/components/ui/breadcrumb",
    props: [
      text("items", "Trail (comma-separated)", "Projects, Website, Settings"),
    ],
    render: (p) => {
      const trail = list(String(p.items))
      return (
        <Breadcrumb>
          <BreadcrumbList>
            {trail.map((i, n) => (
              <React.Fragment key={`${n}-${i}`}>
                {n > 0 && <BreadcrumbSeparator />}
                <BreadcrumbItem>
                  {n === trail.length - 1 ? (
                    <BreadcrumbPage>{i}</BreadcrumbPage>
                  ) : (
                    <span>{i}</span>
                  )}
                </BreadcrumbItem>
              </React.Fragment>
            ))}
          </BreadcrumbList>
        </Breadcrumb>
      )
    },
    jsx(p) {
      const trail = list(String(p.items))
      return `<Breadcrumb><BreadcrumbList>${trail
        .map(
          (i, n) =>
            `${n > 0 ? "<BreadcrumbSeparator />" : ""}<BreadcrumbItem>${
              n === trail.length - 1
                ? `<BreadcrumbPage>${i}</BreadcrumbPage>`
                : `<BreadcrumbLink href="#">${i}</BreadcrumbLink>`
            }</BreadcrumbItem>`
        )
        .join("")}</BreadcrumbList></Breadcrumb>`
    },
  },
  {
    id: "pagination",
    name: "Pagination",
    group: "Molecules",
    importFrom: "@/components/ui/pagination",
    props: [
      pick("pages", "Pages", ["3", "5", "10", "20"], "10"),
      pick("current", "Current", ["1", "2", "3", "4", "5"], "1"),
    ],
    render: (p) => {
      const pages = Number(p.pages)
      const current = Math.min(Number(p.current), pages)
      const shown = Array.from({ length: Math.min(pages, 3) }, (_, i) => i + 1)
      return (
        <Pagination className="w-auto">
          <PaginationContent>
            <PaginationItem>
              <PaginationPrevious />
            </PaginationItem>
            {shown.map((n) => (
              <PaginationItem key={n}>
                <PaginationLink isActive={n === current}>{n}</PaginationLink>
              </PaginationItem>
            ))}
            {pages > 3 && (
              <PaginationItem>
                <PaginationEllipsis />
              </PaginationItem>
            )}
            {pages > 3 && (
              <PaginationItem>
                <PaginationLink isActive={current === pages}>
                  {pages}
                </PaginationLink>
              </PaginationItem>
            )}
            <PaginationItem>
              <PaginationNext />
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      )
    },
    jsx(p) {
      const pages = Number(p.pages)
      const current = Math.min(Number(p.current), pages)
      const link = (n: number) =>
        `<PaginationItem><PaginationLink href="#"${n === current ? " isActive" : ""}>${n}</PaginationLink></PaginationItem>`
      return `<Pagination><PaginationContent><PaginationItem><PaginationPrevious href="#" /></PaginationItem>${Array.from(
        { length: Math.min(pages, 3) },
        (_, i) => link(i + 1)
      ).join(
        ""
      )}${pages > 3 ? `<PaginationItem><PaginationEllipsis /></PaginationItem>${link(pages)}` : ""}<PaginationItem><PaginationNext href="#" /></PaginationItem></PaginationContent></Pagination>`
    },
  },
  {
    id: "select",
    name: "Select",
    group: "Molecules",
    importFrom: "@/components/ui/select",
    props: [
      text("value", "Value", "Standard"),
      text("placeholder", "Placeholder", "Choose one"),
      pick("size", "Size", ["default", "sm"], "default"),
      flag("disabled", "Disabled"),
    ],
    render: (p) => (
      <Select value={String(p.value) || undefined} disabled={!!p.disabled}>
        <SelectTrigger size={p.size as "default"} className="w-60">
          <SelectValue placeholder={String(p.placeholder)}>
            {String(p.value) || undefined}
          </SelectValue>
        </SelectTrigger>
      </Select>
    ),
    jsx(p) {
      return `<Select${p.value ? ` defaultValue="${p.value}"` : ""}${p.disabled ? " disabled" : ""}><SelectTrigger${p.size !== "default" ? ` size="${p.size}"` : ""}><SelectValue placeholder="${p.placeholder}" /></SelectTrigger><SelectContent>{/* SelectItems */}</SelectContent></Select>`
    },
  },
  {
    id: "form-field",
    name: "Form field",
    group: "Molecules",
    importFrom: "@/components/ui/input",
    props: [
      text("label", "Label", "Full name"),
      text("value", "Value", ""),
      text("placeholder", "Placeholder", "Ana Silva"),
      flag("invalid", "Invalid"),
    ],
    render: (p) => (
      <div className="flex w-60 flex-col gap-2">
        <Label>{String(p.label)}</Label>
        <Input
          readOnly
          value={String(p.value)}
          placeholder={String(p.placeholder)}
          aria-invalid={!!p.invalid || undefined}
        />
      </div>
    ),
    jsx(p) {
      return `<div className="flex flex-col gap-2"><Label>${p.label}</Label><Input${p.value ? ` defaultValue="${p.value}"` : ""} placeholder="${p.placeholder}"${p.invalid ? " aria-invalid" : ""} /></div>`
    },
  },
  // ——— Organisms
  {
    id: "table",
    name: "Table",
    group: "Organisms",
    importFrom: "@/components/ui/table",
    props: [
      text("columns", "Columns (comma-separated)", "Name, Role, Status"),
      text(
        "rows",
        "Rows (; between rows, , between cells)",
        "Ana Silva, Designer, Active; Ben Kim, Engineer, Invited; Cleo Park, Manager, Active"
      ),
    ],
    render: (p) => (
      <div className="w-[28rem]">
        <Table>
          <TableHeader>
            <TableRow>
              {list(String(p.columns)).map((c) => (
                <TableHead key={c}>{c}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rowsOf(String(p.rows)).map((r, n) => (
              <TableRow key={n}>
                {r.map((cell, i) => (
                  <TableCell key={i}>{cell}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    ),
    jsx(p) {
      return `<Table><TableHeader><TableRow>${list(String(p.columns))
        .map((c) => `<TableHead>${c}</TableHead>`)
        .join("")}</TableRow></TableHeader><TableBody>${rowsOf(String(p.rows))
        .map(
          (r) =>
            `<TableRow>${r.map((c) => `<TableCell>${c}</TableCell>`).join("")}</TableRow>`
        )
        .join("")}</TableBody></Table>`
    },
  },
]

const words = (name: string) => {
  const w = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase()
  return w.charAt(0).toUpperCase() + w.slice(1)
}

/** One of the app's props as a field. An icon-only size has no room for a label. */
function fieldOf(p: AppProp, name: string): PropDef {
  if (p.type === "boolean") return flag(p.name, words(p.name), p.default)
  if (p.type === "text")
    return text(p.name, words(p.name), p.required ? words(name) : "")
  const options = p.options.filter((o) => o === p.default || !/^icon/.test(o))
  return pick(p.name, words(p.name), options, p.default)
}

/** An entry for a component of the app's own, from what its source declares. */
export function appEntry(
  c: AppComponent,
  as: Pick<LibraryEntry, "id" | "group"> = {
    id: `app-${words(c.name).toLowerCase().replace(/ /g, "-")}`.slice(0, 40),
    group: "Your app",
  }
): LibraryEntry {
  const own = c.props.map((p) => fieldOf(p, c.name))
  if (c.disabled) own.push(flag("disabled", "Disabled"))
  // Its children, under a name none of its props has.
  const label = own.some((d) => d.name === "label") ? "children" : "label"
  const props = c.children ? [text(label, "Label", words(c.name)), ...own] : own
  const required = new Set(
    c.props.flatMap((p) => (p.type === "text" && p.required ? [p.name] : []))
  )
  const Component = c.component
  return {
    ...as,
    name: c.name,
    importFrom: c.importFrom,
    props,
    render: (p) => (
      <Component
        {...Object.fromEntries(
          own.flatMap((d) => (p[d.name] === "" ? [] : [[d.name, p[d.name]]]))
        )}
      >
        {c.children ? String(p[label]) : undefined}
      </Component>
    ),
    jsx(p) {
      const must = own
        .filter((d) => required.has(d.name) && valueOf(d, p) === d.default)
        .map((d) => ` ${d.name}="${valueOf(d, p)}"`)
        .join("")
      const open = `<${c.name}${must}${attrs(this, p, [label])}`
      return c.children ? `${open}>${p[label]}</${c.name}>` : `${open} />`
    },
    instance: { of: Component, props: own.map((d) => d.name) },
  }
}

/**
 * The library as this app has it. A stock entry drawn with the app's own
 * component (read-components.cjs points its import there) offers the
 * variants that component has; the app's other components, the ones that can
 * be drawn on their own, come as entries of their own.
 */
export function withApp(
  stock: LibraryEntry[],
  app: AppComponent[]
): LibraryEntry[] {
  const adapted = stock.map((entry): LibraryEntry => {
    const own = app.find((c) => entry.instance?.of === c.component)
    if (!own) return entry
    const at = { importFrom: own.importFrom }
    // Just a label and props (Button, Badge): everything it declares.
    if (own.alone && own.drawable && entry.props[0]?.name === "label")
      return appEntry(own, { id: entry.id, group: entry.group })
    return {
      ...entry,
      ...at,
      props: entry.props.flatMap((d) => {
        if (d.type !== "enum" || !entry.instance!.props.includes(d.name))
          return [d]
        const p = own.props.find((x) => x.name === d.name)
        return p?.type === "enum"
          ? [{ ...fieldOf(p, own.name), label: d.label }]
          : [d]
      }),
    }
  })
  const drawn = new Set(
    stock.map((e) => e.name.toLowerCase().replace(/ /g, ""))
  )
  const seen = new Set(adapted.map((e) => e.id))
  const rest = app
    .filter((c) => c.alone && c.drawable && !drawn.has(c.name.toLowerCase()))
    .map((c) => appEntry(c))
    .filter((e) => !seen.has(e.id) && seen.add(e.id))
  return [...rest, ...adapted]
}

export const LIBRARY: LibraryEntry[] = withApp(STOCK, APP_COMPONENTS)

export const libraryEntry = (id: string) => LIBRARY.find((e) => e.id === id)

/** Prop names that mean the same thing across components (a Button's label is a Card's title). */
const SAME_AS = [["label", "title", "initials"]]

const sameName = (a: string, b: string) =>
  a === b || SAME_AS.some((g) => g.includes(a) && g.includes(b))

/**
 * The props to keep when a placed component becomes another: each one the
 * old component had that the new one has too, by name (or an equivalent
 * name), of the same kind and — for a choice — with an option that still
 * exists. Everything else falls to the new component's defaults.
 */
export function swapProps(
  from: LibraryEntry | undefined,
  to: LibraryEntry,
  props: Props
): Props {
  if (!from) return {}
  const out: Props = {}
  for (const old of from.props) {
    if (old.name in props === false) continue
    const next = to.props.find(
      (d) =>
        !(d.name in out) && sameName(old.name, d.name) && d.type === old.type
    )
    if (!next) continue
    const v = props[old.name]!
    if (typeof v !== typeof next.default) continue
    if (next.type === "enum" && !next.options.includes(String(v))) continue
    out[next.name] = v
  }
  return out
}

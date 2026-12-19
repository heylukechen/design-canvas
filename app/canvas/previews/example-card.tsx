import { CalendarDays, Users } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"

import { EditableText } from "./editable-text"

type Project = {
  name: string
  team: string
  due: string
  done: number
  total: number
}

const PROJECT: Project = {
  name: "Website refresh",
  team: "Design and engineering",
  due: "Due 14 March",
  done: 18,
  total: 24,
}

/**
 * The example card: a tile written in code, with mock data only. It shows
 * what a card is for — every element here can be selected on the canvas,
 * restyled with tokens and retyped, and the change list names its line.
 * Replace it with your own (see "Add a card" in app/canvas/README.md).
 */
export function ExampleCard({ project = PROJECT }: { project?: Project }) {
  const finished = project.done >= project.total
  const left = project.total - project.done

  return (
    <article className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4 text-card-foreground">
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="type-label-lg text-foreground">
            <EditableText value={project.name} label="Project name" />
          </h3>
          <p className="type-body-compact flex items-center gap-1.5 text-muted-foreground">
            <Users className="size-4 shrink-0" aria-hidden />
            <EditableText value={project.team} label="Team" />
          </p>
        </div>
        <Badge variant={finished ? "secondary" : "default"}>
          {finished ? "Done" : "In progress"}
        </Badge>
      </header>

      <p className="type-body-compact flex items-center gap-1.5 text-muted-foreground">
        <CalendarDays className="size-4 shrink-0" aria-hidden />
        <EditableText value={project.due} label="Due date" />
      </p>

      <div className="flex flex-col gap-1.5">
        <Progress
          value={(project.done / project.total) * 100}
          aria-label="Tasks done"
        />
        <p className="type-small text-muted-foreground">
          {project.done} of {project.total} tasks done
          {finished ? "" : ` · ${left} left`}
        </p>
      </div>

      <footer className="flex items-center justify-end gap-3">
        <Button size="sm">Open project</Button>
      </footer>
    </article>
  )
}

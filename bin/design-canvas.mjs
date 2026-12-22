#!/usr/bin/env node
// Adds the design canvas to an existing Next.js app, updates it, or takes it
// out again. Run it from the app's folder, or name the folder:
//
//   node <design-canvas>/bin/design-canvas.mjs init   [app folder]
//   node <design-canvas>/bin/design-canvas.mjs update [app folder]
//   node <design-canvas>/bin/design-canvas.mjs remove [app folder] --yes
//
//   --dry-run       say what would change, and change nothing
//   --skip-install  print the install command instead of running it
//
// The canvas lands in one folder, <app>/canvas, with its own copies of the
// shadcn/ui components it uses (canvas/ui), so the app's own components and
// lib/ are never touched. Besides that folder it adds two dev-only API routes,
// the packages the canvas imports, and small edits: an import in the global
// stylesheet, a wrapper round the Next config, suppressHydrationWarning on
// the root layout's <html> (for the theme switch), /canvas-changes/ in
// .gitignore, and the /apply-canvas-changes skill for Claude Code in
// .claude/skills. A manifest (canvas/.design-canvas.json) records all of it,
// for update and remove.

import { spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const SOURCE = path.resolve(fileURLToPath(new URL("..", import.meta.url)))
const MANIFEST = ".design-canvas.json"
// Packages the canvas imports; versions come from this repo's package.json.
const DEPS = [
  "class-variance-authority",
  "clsx",
  "cmdk",
  "fflate",
  "fzstd",
  "kiwi-schema",
  "lucide-react",
  "next-themes",
  "radix-ui",
  "tailwind-merge",
]
// Files a team makes its own: update leaves them as they are.
const OWNED = [
  /^canvas\/previews\//,
  /^canvas\/registry\.tsx$/,
  /^canvas\/tokens\.json$/,
]
const SKIP = /(\.test\.ts|test-setup\.ts|\.DS_Store)$/
// Claude Code's command for applying a saved change list, at the app's root.
const SKILL = ".claude/skills/apply-canvas-changes/SKILL.md"

const posix = (p) => p.split(path.sep).join("/")
const major = (v) => Number(String(v ?? "").match(/\d+/)?.[0] ?? NaN)
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"))

/** A relative import from one project file to another, both posix paths. */
export function relativeImport(fromFile, toFile) {
  const rel = path.posix.relative(path.posix.dirname(fromFile), toFile)
  return rel.startsWith(".") ? rel : `./${rel}`
}

/**
 * Where a file of this repo goes in the app (appDir is "app" or "src/app"):
 * the canvas keeps its own copies of components/ui and lib/utils.
 */
export function targetOf(rel, appDir) {
  if (rel.startsWith("components/ui/"))
    return `${appDir}/canvas/ui/${rel.slice("components/ui/".length)}`
  if (rel.replace(/\.ts$/, "") === "lib/utils")
    return `${appDir}/canvas/ui/utils${rel.endsWith(".ts") ? ".ts" : ""}`
  if (rel.startsWith("app/")) return `${appDir}/${rel.slice(4)}`
  return null
}

/**
 * Point a file's "@/…" imports at where those files land in the app, as
 * relative paths, so the canvas needs no path alias. Returns the new text
 * and the shared files (components/ui, lib/utils) it pulls in.
 */
export function rewriteImports(text, fileTarget, appDir) {
  const needs = new Set()
  const out = text.replace(
    /(\bfrom\s*|\bimport\(\s*|\bimport\s+)(["'])@\/([^"']+)\2/g,
    (all, lead, quote, spec) => {
      const to = targetOf(spec, appDir)
      if (!to) throw new Error(`${fileTarget}: can't place import "@/${spec}"`)
      if (spec.startsWith("components/ui/")) needs.add(`${spec}.tsx`)
      if (spec === "lib/utils") needs.add("lib/utils.ts")
      return `${lead}${quote}${relativeImport(fileTarget, to)}${quote}`
    }
  )
  return { text: out, needs: [...needs] }
}

/** The skill, with this repo's paths to the canvas made the app's. */
export const skillText = (text, appDir) =>
  text.replaceAll("app/canvas/", `${appDir}/canvas/`)

/** Add the canvas's theme layer right after the Tailwind import. */
export function addCssImport(css, spec) {
  if (css.includes("canvas/canvas.css")) return css
  const m = css.match(/^@import\s+["']tailwindcss["'][^;\n]*;?[ \t]*$/m)
  if (!m) return null
  const end = m.index + m[0].length
  return `${css.slice(0, end)}\n@import "${spec}";${css.slice(end)}`
}

/** next-themes sets the theme's class on <html> before React hydrates. */
export function addHydrationFlag(layout) {
  if (layout.includes("suppressHydrationWarning")) return layout
  return layout.replace(/<html(?=[\s>])/, "<html suppressHydrationWarning")
}

export const removeHydrationFlag = (layout) =>
  layout.replace("<html suppressHydrationWarning", "<html")

export function removeCssImport(css) {
  return css.replace(
    /^@import\s+["'][^"']*canvas\/canvas\.css["'];?[ \t]*\n?/m,
    ""
  )
}

const HEAD = /^(?:\s*(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/))*[ \t]*\n?/
const IMPORT = /^import\s[\s\S]*?["'][^"']+["'];?[ \t]*$/gm
const NOT_LAST =
  /\n(?:export|import|const|let|var|function|async|class|module\.exports|type|interface)\b/

/**
 * Wrap the Next config's default export (or module.exports) in
 * withDesignCanvas(…) and import it. Null when the file isn't a shape this
 * can edit safely: then the person adds the two lines by hand.
 */
export function wrapNextConfig(text, helper) {
  if (text.includes("withDesignCanvas")) return text
  const cjs =
    /^module\.exports\s*=/m.test(text) && !/^export default/m.test(text)
  const exp = cjs ? /^module\.exports\s*=\s*/gm : /^export default\s+/gm
  const found = [...text.matchAll(exp)]
  if (found.length !== 1) return null
  const at = found[0].index
  const lead = found[0][0]
  const rest = text.slice(at + lead.length).trim()
  const semi = rest.endsWith(";") ? ";" : "" // the file's own style
  const expr = rest.replace(/;$/, "")
  if (!expr || NOT_LAST.test(expr)) return null
  const body = `${text.slice(0, at)}${lead}withDesignCanvas(${expr})${semi}\n`
  const line = cjs
    ? `const { withDesignCanvas } = require("${helper}")${semi}`
    : `import { withDesignCanvas } from "${helper}"${semi}`
  const imports = cjs ? [] : [...body.matchAll(IMPORT)]
  const last = imports.at(-1)
  if (last) {
    const cut = last.index + last[0].length
    return `${body.slice(0, cut)}\n${line}${body.slice(cut)}`
  }
  // After leading comments (// @ts-check, a licence), but above a doc
  // comment that belongs to the export itself.
  let cut = body.match(HEAD)[0].length
  const doc = body.slice(0, cut).match(/\/\*\*(?:(?!\*\/)[\s\S])*\*\/\s*$/)
  if (doc && cut === at) cut = doc.index
  return `${body.slice(0, cut)}${line}\n\n${body.slice(cut)}`
}

export function unwrapNextConfig(text) {
  // withDesignCanvas(config, { include }) is someone's own edit: by hand.
  if (/withDesignCanvas\([^)]*,\s*\{/.test(text)) return null
  const out = text
    .replace(
      /^.*with-design-canvas\.cjs["']\)?;?[ \t]*\n(\n?)/m,
      (line, blank, at) => {
        // Placed after an import, it took no blank line of its own.
        const prev = text.slice(0, at).trimEnd().split("\n").at(-1) ?? ""
        const afterImport = /["'`]\)?;?$/.test(prev) && !/\*\/$/.test(prev)
        return afterImport ? blank : ""
      }
    )
    .replace(
      /^(export default|module\.exports\s*=)\s*withDesignCanvas\(([\s\S]*)\)(;?)\s*$/m,
      (all, lead, inner, semi) => `${lead} ${inner.trim()}${semi}\n`
    )
  return out.includes("withDesignCanvas") ? null : out
}

// ---------------------------------------------------------------------------

function fail(message) {
  console.error(`\n✗ ${message}\n`)
  process.exit(1)
}

function walk(dir, base = dir) {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const full = path.join(dir, d.name)
    return d.isDirectory()
      ? walk(full, base)
      : [posix(path.relative(base, full))]
  })
}

/** The app: its folders, files to edit and package manager. */
function inspect(root) {
  if (!fs.existsSync(path.join(root, "package.json")))
    fail(`No package.json in ${root}. Run this in your Next.js app's folder.`)
  const pkg = readJson(path.join(root, "package.json"))
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }
  const installed = (name) => {
    const file = path.join(root, "node_modules", name, "package.json")
    return fs.existsSync(file) ? readJson(file).version : deps[name]
  }
  const need = [
    ["next", 16, "Next.js 16 or later (its Turbopack loader rules)"],
    ["react", 19, "React 19"],
    ["tailwindcss", 4, "Tailwind CSS v4"],
  ]
  for (const [name, min, what] of need)
    if (!(major(installed(name)) >= min))
      fail(
        `The canvas needs ${what}; this app has ${name} ${installed(name) ?? "missing"}.`
      )

  const appDir = ["app", "src/app"].find((d) =>
    fs.existsSync(path.join(root, d))
  )
  if (!appDir)
    fail("No app/ or src/app/ folder: the canvas needs the App Router.")

  const exists = (p) => fs.existsSync(path.join(root, p))
  let css = null
  try {
    const configured = readJson(path.join(root, "components.json")).tailwind
      ?.css
    if (configured && exists(configured)) css = configured
  } catch {}
  const isTailwind = (p) =>
    /@import\s+["']tailwindcss["']/.test(
      fs.readFileSync(path.join(root, p), "utf8")
    )
  css ??= [
    `${appDir}/globals.css`,
    `${appDir}/global.css`,
    "src/styles/globals.css",
    "styles/globals.css",
    ...walk(path.join(root, appDir))
      .map((f) => `${appDir}/${f}`)
      .filter((f) => f.endsWith(".css")),
  ].find((p) => exists(p) && isTailwind(p))

  if (
    css &&
    /@import\s+["']tailwindcss["'][^;\n]*prefix\(/.test(
      fs.readFileSync(path.join(root, css), "utf8")
    )
  )
    fail(
      `${css} sets a Tailwind prefix; the canvas's classes are written without one.`
    )

  const config = [
    "next.config.ts",
    "next.config.mts",
    "next.config.mjs",
    "next.config.js",
    "next.config.cjs",
  ].find(exists)
  const pm = exists("pnpm-lock.yaml")
    ? "pnpm"
    : exists("yarn.lock")
      ? "yarn"
      : exists("bun.lock") || exists("bun.lockb")
        ? "bun"
        : "npm"
  return { pkg, deps, installed, appDir, css, config, pm, exists }
}

/**
 * Every file the canvas needs, read from this repo and placed for the app.
 * host says what the app's stylesheet already has: tw-animate-css, and a
 * dark theme (without one the canvas starts light, not the system's).
 */
function collect(appDir, host) {
  const files = new Map()
  const queue = [
    ...walk(path.join(SOURCE, "app/canvas")).map((f) => `app/canvas/${f}`),
    ...walk(path.join(SOURCE, "app/api/canvas-changes")).map(
      (f) => `app/api/canvas-changes/${f}`
    ),
    "app/api/canvas-local-only.ts",
  ].filter((f) => !SKIP.test(f) && !f.endsWith(MANIFEST))
  const seen = new Set(queue)
  while (queue.length) {
    const rel = queue.shift()
    const to = targetOf(rel, appDir)
    let text = fs.readFileSync(path.join(SOURCE, rel), "utf8")
    if (/\.(tsx?|cjs|mjs)$/.test(rel)) {
      const r = rewriteImports(text, to, appDir)
      text = r.text
      for (const file of r.needs.filter((f) => !seen.has(f))) {
        seen.add(file)
        queue.push(file)
      }
    }
    if (rel === "app/canvas/canvas.css" && !host.animate)
      text = `@import "tw-animate-css";\n${text}`
    if (rel === "app/canvas/layout.tsx" && !host.dark)
      text = text.replace('defaultTheme="system"', 'defaultTheme="light"')
    files.set(to, text)
  }
  files.set(
    SKILL,
    skillText(fs.readFileSync(path.join(SOURCE, SKILL), "utf8"), appDir)
  )
  return files
}

function run(argv) {
  const args = argv.filter((a) => !a.startsWith("--"))
  const flags = new Set(argv.filter((a) => a.startsWith("--")))
  const [command, dir = "."] = args
  if (!["init", "update", "remove"].includes(command))
    fail(
      "Usage: design-canvas <init|update|remove> [app folder] [--dry-run] [--skip-install] [--yes]"
    )
  const root = path.resolve(dir)
  const dry =
    flags.has("--dry-run") || (command === "remove" && !flags.has("--yes"))
  const app = inspect(root)
  const { appDir } = app
  const canvasDir = `${appDir}/canvas`
  const manifestPath = `${canvasDir}/${MANIFEST}`
  const notes = []
  const say = (line) => console.log(`  ${line}`)
  const write = (rel, text) => {
    if (dry) return
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    fs.writeFileSync(path.join(root, rel), text)
  }
  const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")
  const manifest = app.exists(manifestPath)
    ? readJson(path.join(root, manifestPath))
    : null

  console.log(
    `\nDesign canvas: ${command} in ${root}${dry ? " (dry run: nothing changes)" : ""}\n`
  )

  if (command === "remove") {
    if (!manifest)
      fail(`No ${manifestPath}: nothing this tool installed to remove.`)
    const inCanvas = walk(path.join(root, canvasDir)).map(
      (f) => `${canvasDir}/${f}`
    )
    const outside = manifest.files.filter(
      (f) => !f.startsWith(`${canvasDir}/`) && app.exists(f)
    )
    say(
      `- ${canvasDir}/ (${inCanvas.length} files, your cards in previews/ included)`
    )
    for (const f of outside) say(`- ${f}`)
    if (!dry) {
      fs.rmSync(path.join(root, canvasDir), { recursive: true, force: true })
      for (const f of outside) fs.rmSync(path.join(root, f), { force: true })
      for (const d of [
        `${appDir}/api/canvas-changes/asset`,
        `${appDir}/api/canvas-changes`,
        `${appDir}/api`,
        path.posix.dirname(SKILL),
        ".claude/skills",
        ".claude",
      ]) {
        const full = path.join(root, d)
        if (fs.existsSync(full) && !fs.readdirSync(full).length)
          fs.rmdirSync(full)
      }
    }
    if (manifest.css && app.exists(manifest.css)) {
      write(manifest.css, removeCssImport(read(manifest.css)))
      say(`~ ${manifest.css}: drops the canvas's theme import`)
    }
    if (manifest.layout && app.exists(manifest.layout)) {
      write(manifest.layout, removeHydrationFlag(read(manifest.layout)))
      say(`~ ${manifest.layout}: drops suppressHydrationWarning`)
    }
    if (manifest.config && app.exists(manifest.config)) {
      const before = read(manifest.config)
      const after = manifest.configCreated ? null : unwrapNextConfig(before)
      if (manifest.configCreated) {
        if (!dry) fs.rmSync(path.join(root, manifest.config))
        say(`- ${manifest.config}`)
      } else if (after) {
        write(manifest.config, after)
        say(`~ ${manifest.config}: drops withDesignCanvas`)
      } else
        notes.push(`Take withDesignCanvas out of ${manifest.config} by hand.`)
    }
    if (app.exists(".gitignore")) {
      const g = read(".gitignore")
      const after = g.replace(
        /(^|\n)\n# Design canvas[^\n]*\n\/canvas-changes\/\n/,
        "$1"
      )
      if (after !== g) write(".gitignore", after)
    }
    if (manifest.added?.length)
      notes.push(
        `It had added: ${manifest.added.join(", ")}. Remove any your app doesn't use.`
      )
    if (dry) notes.push("Run again with --yes to remove it.")
    return finish(notes)
  }

  if (command === "init" && manifest)
    fail(`The canvas is already in ${canvasDir}. Use update.`)
  if (command === "update" && !manifest)
    fail(`No ${manifestPath}. Use init first.`)
  if (command === "init")
    for (const p of [
      canvasDir,
      `${appDir}/api/canvas-changes`,
      `${appDir}/api/canvas-local-only.ts`,
      SKILL,
    ])
      if (app.exists(p)) fail(`${p} already exists. Move it aside first.`)

  // 1. The canvas's files.
  const cssText = app.css ? read(app.css) : ""
  const hasAnimate = /tw-animate-css|tailwindcss-animate/.test(cssText)
  // Dark values of its own: a `.dark { --… }` rule or a dark media query.
  const hasDark = /\.dark\s*\{[^}]*--|prefers-color-scheme:\s*dark/.test(
    cssText
  )
  const files = collect(appDir, { animate: hasAnimate, dark: hasDark })
  const counts = { added: 0, updated: 0, kept: 0, removed: 0 }
  const owned = (rel) =>
    OWNED.some((re) => re.test(rel.slice(appDir.length + 1)))
  for (const [rel, text] of files) {
    const state = !app.exists(rel)
      ? "added"
      : owned(rel)
        ? "kept"
        : read(rel) !== text
          ? "updated"
          : null
    if (!state) continue
    counts[state]++
    if (state !== "kept") write(rel, text)
  }
  for (const rel of manifest?.files ?? [])
    if (!files.has(rel) && !owned(rel) && app.exists(rel)) {
      counts.removed++
      if (!dry) fs.rmSync(path.join(root, rel))
    }
  say(
    `+ ${canvasDir}/, ${appDir}/api/canvas-changes and ${path.posix.dirname(SKILL)}: ${counts.added} added, ${counts.updated} updated, ${counts.removed} removed, ${counts.kept} of your own kept`
  )

  // 2. The theme layer, imported by the app's global stylesheet.
  let cssDone = false
  if (app.css) {
    const spec = relativeImport(app.css, `${canvasDir}/canvas.css`)
    const after = addCssImport(cssText, spec)
    if (after && after !== cssText) {
      write(app.css, after)
      say(`~ ${app.css}: imports ${spec}`)
    }
    cssDone = Boolean(after)
  }
  if (!cssDone)
    notes.push(
      `Add @import "<path to>/${canvasDir}/canvas.css"; to your global stylesheet, after @import "tailwindcss".`
    )

  // 3. The Next config: the source tags and the editor, in dev.
  const helper = `./${canvasDir}/tooling/with-design-canvas.cjs`
  let config = app.config
  let configCreated = manifest?.configCreated ?? false
  if (!config) {
    config = app.exists("tsconfig.json") ? "next.config.ts" : "next.config.mjs"
    configCreated = true
    write(
      config,
      `import { withDesignCanvas } from "${helper}"\n\nexport default withDesignCanvas({})\n`
    )
    say(`+ ${config}`)
  } else {
    const before = read(config)
    const after = wrapNextConfig(before, helper)
    if (!after) {
      notes.push(
        `Wrap your Next config by hand in ${config}:\n      import { withDesignCanvas } from "${helper}"\n      export default withDesignCanvas(nextConfig)`
      )
    } else if (after !== before) {
      write(config, after)
      say(`~ ${config}: wrapped in withDesignCanvas`)
    }
  }

  // 4. The canvas's theme switch sets a class on <html>.
  const layout = ["layout.tsx", "layout.jsx", "layout.js"]
    .map((f) => `${appDir}/${f}`)
    .find(app.exists)
  let layoutEdited = manifest?.layout ?? null
  if (!layout)
    notes.push(
      `No ${appDir}/layout.tsx: /canvas needs a root layout that imports your global stylesheet.`
    )
  else {
    const before = read(layout)
    const after = addHydrationFlag(before)
    if (after !== before) {
      write(layout, after)
      layoutEdited = layout
      say(
        `~ ${layout}: <html suppressHydrationWarning> (the theme switch sets its class)`
      )
    }
  }

  // 5. Saved change lists stay out of git.
  const ignore = app.exists(".gitignore") ? read(".gitignore") : ""
  if (!ignore.includes("canvas-changes")) {
    const sep = ignore && !ignore.endsWith("\n") ? "\n" : ""
    write(
      ".gitignore",
      `${ignore}${sep}\n# Design canvas: change lists saved from /canvas in dev\n/canvas-changes/\n`
    )
    say("~ .gitignore: /canvas-changes/")
  }
  if (
    /^\/?\.claude\/?\*?[ \t]*$/m.test(ignore) &&
    !ignore.includes("!/.claude/skills")
  )
    notes.push(
      "Your .gitignore leaves out .claude/, so /apply-canvas-changes stays on this machine. To share it with your team, make that line /.claude/* and add !/.claude/skills/ below it."
    )

  // 6. Packages.
  const source = readJson(path.join(SOURCE, "package.json"))
  const want = [...DEPS, ...(hasAnimate ? [] : ["tw-animate-css"])]
  const missing = want.filter((d) => !app.deps[d])
  const added = [...new Set([...(manifest?.added ?? []), ...missing])]
  for (const d of want.filter((d) => app.deps[d]))
    if (major(app.installed(d)) !== major(source.dependencies[d]))
      notes.push(
        `Your ${d} is ${app.installed(d)}; the canvas is written against ${source.dependencies[d]}.`
      )
  const devMissing = app.deps.typescript ? [] : ["typescript"]
  const installs = [
    [missing.map((d) => `${d}@${source.dependencies[d]}`), false],
    [devMissing.map((d) => `${d}@${source.devDependencies[d]}`), true],
  ].filter(([list]) => list.length)
  for (const [list, dev] of installs) {
    const cmd = {
      pnpm: ["pnpm", "add", ...(dev ? ["-D"] : [])],
      yarn: ["yarn", "add", ...(dev ? ["-D"] : [])],
      bun: ["bun", "add", ...(dev ? ["-d"] : [])],
      npm: ["npm", "install", ...(dev ? ["-D"] : [])],
    }[app.pm].concat(list)
    if (dry || flags.has("--skip-install")) {
      notes.push(`Install: ${cmd.join(" ")}`)
      continue
    }
    say(`$ ${cmd.join(" ")}`)
    const r = spawnSync(cmd[0], cmd.slice(1), {
      cwd: root,
      stdio: "inherit",
      shell: process.platform === "win32",
    })
    if (r.status !== 0)
      notes.push(`The install failed; run it yourself: ${cmd.join(" ")}`)
  }

  // 7. What was installed, for update and remove.
  write(
    manifestPath,
    JSON.stringify(
      {
        version: source.version,
        files: [...files.keys()].sort(),
        css: cssDone ? app.css : null,
        config,
        configCreated,
        layout: layoutEdited,
        added,
      },
      null,
      2
    ) + "\n"
  )

  if (/--webpack/.test(app.pkg.scripts?.dev ?? ""))
    notes.push(
      "Your dev script uses webpack; the canvas's source tags need Turbopack (Next's default)."
    )
  if (command === "init")
    notes.push(
      `Next: run your dev server and open /canvas. To add a card, put a <name>.canvas.tsx file next to a component (see ${canvasDir}/README.md).`,
      "Changes → Save writes the designer's edits to canvas-changes/; in Claude Code, /apply-canvas-changes applies them."
    )
  return finish(notes)
}

function finish(notes) {
  if (notes.length) console.log(`\n${notes.map((n) => `• ${n}`).join("\n")}`)
  console.log("")
}

const entry = process.argv[1] && fs.realpathSync(process.argv[1])
if (entry === fs.realpathSync(fileURLToPath(import.meta.url)))
  run(process.argv.slice(2))

// Turbopack loader that gives the Assets tab the app's own components. It
// runs on two files, and needs nothing from the app but its source:
//
// - ../app-components.ts is replaced with an import of each component in the
//   app's components/ui, and the props its types and cva() variants declare.
// - ../library.tsx has its ./ui/<name> imports (the canvas's private copies)
//   pointed at the app's components/ui/<name> where the app has that file
//   and it exports everything the library uses from it.
//
// In the canvas's own repo there are no private copies, and both files stay
// as they are. Wired up by with-design-canvas.cjs, which passes the folders.

// Turbopack runs loaders as CommonJS, so this file uses require().
/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("node:fs")
const path = require("node:path")
const ts = require("typescript")

const { projectFiles } = require("./find-cards.cjs")

const FOLDERS = ["components/ui", "src/components/ui"]
const NOT_SOURCE = /\.(test|spec|stories|story|canvas)\.tsx$/
// Elements that take no children.
const VOID = /^(input|textarea|img|hr|br)$/i
/** React's and HTML's own prop types: children, and nothing to list. */
const HTML_PROPS =
  /^(React\.)?(ComponentProps(WithRef|WithoutRef)?|\w*HTMLAttributes|\w*HTMLProps|HTMLProps|DetailedHTMLProps|SVGProps)$/
const PLUMBING = new Set(["className", "style", "id", "key", "ref", "asChild"])

/**
 * @typedef {{ name: string, type: "enum", options: string[], default: string }
 *   | { name: string, type: "text", required: boolean }
 *   | { name: string, type: "boolean", default: boolean }} Prop
 * @typedef {{ props: Prop[], children: boolean, disabled: boolean, drawable: boolean }} Shape
 * @typedef {{ name: string, export: string } & Shape} Found
 */

/** @param {import("typescript").Node | undefined} n */
const nameOf = (n) =>
  n && (ts.isIdentifier(n) || ts.isStringLiteral(n)) ? n.text : ""

/** @param {string} file */
const pascal = (file) =>
  path
    .basename(file, ".tsx")
    .split(/[^A-Za-z0-9]+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join("")

/**
 * The components a file exports, and what each can be given.
 * @param {string} file
 * @param {string} source
 * @returns {Found[]}
 */
function readComponents(file, source) {
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  )
  /** @type {Map<string, import("typescript").Node>} */
  const values = new Map()
  /** @type {Map<string, import("typescript").InterfaceDeclaration | import("typescript").TypeAliasDeclaration>} */
  const types = new Map()
  /** exported name → local name @type {Map<string, string>} */
  const exported = new Map()

  for (const s of sf.statements) {
    const mods = ts.canHaveModifiers(s) ? (ts.getModifiers(s) ?? []) : []
    const isExport = mods.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    const isDefault = mods.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)
    if (ts.isFunctionDeclaration(s)) {
      const name = s.name?.text ?? pascal(file)
      values.set(name, s)
      if (isExport) exported.set(isDefault ? "default" : name, name)
    } else if (ts.isVariableStatement(s)) {
      for (const d of s.declarationList.declarations) {
        const name = nameOf(d.name)
        if (!name || !d.initializer) continue
        values.set(name, d.initializer)
        if (isExport) exported.set(name, name)
      }
    } else if (ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) {
      types.set(s.name.text, s)
    } else if (ts.isExportAssignment(s) && ts.isIdentifier(s.expression)) {
      exported.set("default", s.expression.text)
    } else if (
      ts.isExportDeclaration(s) &&
      !s.moduleSpecifier &&
      s.exportClause &&
      ts.isNamedExports(s.exportClause)
    ) {
      for (const e of s.exportClause.elements)
        exported.set(e.name.text, (e.propertyName ?? e.name).text)
    }
  }

  /** @param {import("typescript").Node | undefined} obj @param {string} key */
  const member = (obj, key) => {
    if (!obj || !ts.isObjectLiteralExpression(obj)) return undefined
    const p = obj.properties.find(
      (x) => ts.isPropertyAssignment(x) && nameOf(x.name) === key
    )
    return p && ts.isPropertyAssignment(p) ? p.initializer : undefined
  }

  /** cva(base, { variants, defaultVariants }) as props. @param {string} name */
  const variantsOf = (name) => {
    const call = values.get(name)
    /** @type {Prop[]} */
    const props = []
    if (!call || !ts.isCallExpression(call)) return props
    const config = call.arguments.find((a) => ts.isObjectLiteralExpression(a))
    const variants = member(config, "variants")
    if (!variants || !ts.isObjectLiteralExpression(variants)) return props
    for (const v of variants.properties) {
      if (!ts.isPropertyAssignment(v)) continue
      if (!ts.isObjectLiteralExpression(v.initializer)) continue
      const options = v.initializer.properties
        .map((o) =>
          o.name ? o.name.getText(sf).replace(/^["']|["']$/g, "") : ""
        )
        .filter(Boolean)
      const def = member(member(config, "defaultVariants"), nameOf(v.name))
      const text = def ? def.getText(sf).replace(/^["']|["']$/g, "") : ""
      props.push(...choice(nameOf(v.name), options, text))
    }
    return props
  }

  /**
   * @param {string} name
   * @param {string[]} options
   * @param {string} def
   * @returns {Prop[]}
   */
  const choice = (name, options, def) => {
    if (options.length && options.every((o) => o === "true" || o === "false"))
      return [{ name, type: "boolean", default: def === "true" }]
    const first = options.includes(def) ? def : options[0]
    return first ? [{ name, type: "enum", options, default: first }] : []
  }

  /** @returns {Shape} */
  const empty = () => ({
    props: [],
    children: false,
    disabled: false,
    drawable: true,
  })

  /** @param {Shape} into @param {Shape} from */
  const add = (into, from) => {
    for (const p of from.props)
      if (!into.props.some((x) => x.name === p.name)) into.props.push(p)
    into.children ||= from.children
    into.disabled ||= from.disabled
    into.drawable &&= from.drawable
  }

  /** @param {readonly import("typescript").TypeElement[]} members */
  const fromMembers = (members) => {
    const out = empty()
    for (const m of members) {
      const name = nameOf(m.name)
      if (!name || !ts.isPropertySignature(m) || !m.type) {
        if (!m.questionToken) out.drawable = false
        continue
      }
      if (name === "children") {
        out.children = /ReactNode|string|ReactElement/.test(m.type.getText(sf))
        if (!out.children && !m.questionToken) out.drawable = false
        continue
      }
      if (PLUMBING.has(name)) continue
      const local =
        ts.isTypeReferenceNode(m.type) && types.get(m.type.typeName.getText(sf))
      const t = local && ts.isTypeAliasDeclaration(local) ? local.type : m.type
      const parts = (ts.isUnionTypeNode(t) ? [...t.types] : [t]).filter(
        (x) => !/^(undefined|null)$/.test(x.getText(sf))
      )
      const literals = parts.flatMap((x) =>
        ts.isLiteralTypeNode(x) && ts.isStringLiteral(x.literal)
          ? [x.literal.text]
          : []
      )
      const required = !m.questionToken
      if (literals.length && literals.length === parts.length)
        out.props.push(...choice(name, literals, ""))
      else if (parts.some((x) => x.kind === ts.SyntaxKind.BooleanKeyword))
        out.props.push({ name, type: "boolean", default: false })
      else if (
        parts.some(
          (x) =>
            x.kind === ts.SyntaxKind.StringKeyword ||
            /^(React\.)?ReactNode$/.test(x.getText(sf))
        )
      )
        out.props.push({ name, type: "text", required })
      // Something it can't do without and the panel can't write.
      else if (required) out.drawable = false
    }
    return out
  }

  /**
   * @param {string} name
   * @param {readonly import("typescript").TypeNode[]} args
   * @param {number} depth
   * @returns {Shape}
   */
  const fromName = (name, args, depth) => {
    const out = empty()
    if (/^VariantProps$/.test(name) && args[0] && ts.isTypeQueryNode(args[0])) {
      out.props = variantsOf(args[0].exprName.getText(sf))
    } else if (HTML_PROPS.test(name)) {
      const tag = `${name.replace(/^React\.|HTML\w*$/g, "")} ${args[0]?.getText(sf) ?? ""}`
      const native = tag.match(/["'](\w+)["']|HTML(\w+?)Element|^(\w+) /)
      const el = native?.[1] ?? native?.[2] ?? native?.[3] ?? ""
      out.children = !VOID.test(el)
      out.disabled = /^(button|input|textarea|select)$/i.test(el)
    } else if (/^(React\.)?PropsWithChildren$/.test(name)) {
      if (args[0]) add(out, fromType(args[0], depth + 1))
      out.children = true
    } else if (/^(Omit|Partial|Required|Readonly|Pick)$/.test(name)) {
      if (args[0]) add(out, fromType(args[0], depth + 1))
      const cut = args[1]?.getText(sf) ?? ""
      if (name === "Omit")
        out.props = out.props.filter((p) => !cut.includes(`"${p.name}"`))
    } else {
      const local = types.get(name)
      if (!local) out.drawable = false
      else if (ts.isTypeAliasDeclaration(local))
        add(out, fromType(local.type, depth + 1))
      else {
        add(out, fromMembers(local.members))
        for (const h of local.heritageClauses ?? [])
          for (const t of h.types)
            add(
              out,
              fromName(
                t.expression.getText(sf),
                t.typeArguments ?? [],
                depth + 1
              )
            )
      }
    }
    return out
  }

  /**
   * @param {import("typescript").TypeNode} type
   * @param {number} [depth]
   * @returns {Shape}
   */
  const fromType = (type, depth = 0) => {
    const out = empty()
    if (depth > 6) return out
    if (ts.isIntersectionTypeNode(type))
      for (const t of type.types) add(out, fromType(t, depth + 1))
    else if (ts.isParenthesizedTypeNode(type))
      add(out, fromType(type.type, depth + 1))
    else if (ts.isTypeLiteralNode(type)) add(out, fromMembers(type.members))
    else if (ts.isTypeReferenceNode(type))
      add(
        out,
        fromName(type.typeName.getText(sf), type.typeArguments ?? [], depth)
      )
    else out.drawable = false
    return out
  }

  /** @param {string} local @returns {Shape | null} */
  const shapeOf = (local) => {
    let fn = values.get(local)
    /** @type {import("typescript").TypeNode | undefined} */
    let type
    // forwardRef<El, Props>(…) and memo(…), either round the other.
    while (fn && ts.isCallExpression(fn)) {
      const callee = fn.expression.getText(sf)
      if (!/^(React\.)?(forwardRef|memo)$/.test(callee)) return null
      if (callee.endsWith("forwardRef")) type ??= fn.typeArguments?.[1]
      const inner = fn.arguments[0]
      fn = inner && ts.isIdentifier(inner) ? values.get(inner.text) : inner
    }
    if (
      !fn ||
      !(
        ts.isFunctionDeclaration(fn) ||
        ts.isArrowFunction(fn) ||
        ts.isFunctionExpression(fn)
      )
    )
      return null
    const param = fn.parameters[0]
    type ??= param?.type
    const out = empty()
    if (type) add(out, fromType(type))
    // An untyped props object could need anything.
    else if (param) out.drawable = false
    // `variant = "outline"` in the parameters is the default that counts.
    if (param && ts.isObjectBindingPattern(param.name))
      for (const b of param.name.elements) {
        const p = out.props.find(
          (x) => x.name === nameOf(b.propertyName ?? b.name)
        )
        const def = b.initializer
        if (!p || !def) continue
        if (p.type === "enum" && ts.isStringLiteral(def)) {
          if (p.options.includes(def.text)) p.default = def.text
        } else if (p.type === "boolean")
          p.default = def.kind === ts.SyntaxKind.TrueKeyword
      }
    out.disabled &&= !out.props.some((p) => p.name === "disabled")
    out.props = out.props.filter((p) => /^[a-zA-Z]{1,30}$/.test(p.name))
    return out
  }

  /** @type {Found[]} */
  const found = []
  for (const [as, local] of exported) {
    const name = as === "default" ? local : as
    if (!/^[A-Z]/.test(name) || /^[A-Z0-9_]+$/.test(name)) continue
    const shape = shapeOf(local)
    if (shape) found.push({ name, export: as, ...shape })
  }
  return found
}

/**
 * Every name a file exports, types aside.
 * @param {string} source
 */
function exportedNames(source) {
  const names = new Set()
  for (const m of source.matchAll(
    /export\s+(?:async\s+)?(?:function|const|let|class)\s+([\w$]+)/g
  ))
    names.add(m[1])
  for (const m of source.matchAll(/export\s*\{([^}]*)\}/g))
    for (const part of (m[1] ?? "").split(","))
      names.add(
        part
          .trim()
          .split(/\s+as\s+/)
          .pop()
      )
  return names
}

/**
 * The library's source with its private copies swapped for the app's files.
 * Only for a file that exports every name used and is built on Radix (or on
 * nothing): the library writes Radix's props (type="single", asChild).
 * @param {string} source library.tsx
 * @param {(name: string) => string | null} read the app's file for a name
 * @param {(name: string) => string} specOf how library.tsx imports it
 */
function withAppFiles(source, read, specOf) {
  return source.replace(
    /import\s*\{([^}]*)\}\s*from\s*(["'])\.\/ui\/([\w-]+)\2/g,
    (all, list, quote, name) => {
      const app = read(name)
      if (app === null || /@base-ui/.test(app)) return all
      const has = exportedNames(app)
      const used = String(list)
        .split(",")
        .map((n) => n.trim())
        .filter(Boolean)
      return used.every((n) => has.has(n))
        ? `import {${list}} from ${quote}${specOf(name)}${quote}`
        : all
    }
  )
}

/** @param {string} p */
const posix = (p) => p.split(path.sep).join("/")
/** @param {string} from @param {string} file */
const importOf = (from, file) => {
  const rel = posix(path.relative(from, file)).replace(/\.tsx$/, "")
  return rel.startsWith(".") ? rel : `./${rel}`
}

/**
 * @this {{ resourcePath: string, addDependency(file: string): void, addContextDependency(dir: string): void, getOptions?(): { folders?: string[] } }}
 * @param {string} source
 */
function readComponentsLoader(source) {
  const root = process.cwd()
  const here = path.dirname(this.resourcePath)
  // The canvas's own repo: components/ui is the library already.
  if (!fs.existsSync(path.join(here, "ui"))) return source
  const folders = (this.getOptions?.().folders ?? FOLDERS)
    .map((f) => path.join(root, f))
    .filter((f) => fs.existsSync(f))
  for (const dir of folders) this.addContextDependency(dir)
  const files = [
    ...new Set(folders.flatMap((dir) => projectFiles(dir, /\.tsx$/))),
  ]
    .filter((f) => !NOT_SOURCE.test(f))
    .sort()
  for (const f of files) this.addDependency(f)

  if (path.basename(this.resourcePath) === "library.tsx") {
    /** @param {string} name */
    const fileOf = (name) =>
      files.find((f) => path.basename(f) === `${name}.tsx`)
    return withAppFiles(
      source,
      (name) => {
        const f = fileOf(name)
        return f ? fs.readFileSync(f, "utf8") : null
      },
      (name) => importOf(here, fileOf(name) ?? "")
    )
  }

  const read = files
    .map((file) => ({
      file,
      parts: readComponents(file, fs.readFileSync(file, "utf8")),
    }))
    .filter((f) => f.parts.length)
  return [
    ...read.map(
      (f, i) =>
        `import * as c${i} from ${JSON.stringify(importOf(here, f.file))}`
    ),
    "export const APP_COMPONENTS = [",
    ...read.flatMap(({ file, parts }, i) =>
      parts.map((p) => {
        const rel = posix(path.relative(root, file))
        const meta = {
          ...p,
          importFrom: `@/${rel.replace(/^src\//, "").replace(/\.tsx$/, "")}`,
          alone: parts.length === 1,
        }
        return `  { ...${JSON.stringify(meta)}, component: c${i}[${JSON.stringify(p.export)}] },`
      })
    ),
    "]",
    "",
  ].join("\n")
}

module.exports = Object.assign(readComponentsLoader, {
  readComponents,
  exportedNames,
  withAppFiles,
})

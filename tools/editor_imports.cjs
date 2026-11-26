// Report literal module dependencies. An indirect loader or an unreadable
// program makes the caller fingerprint the entire installation.
const fs = require("node:fs")
const path = require("node:path")
const {createRequire, isBuiltin} = require("node:module")
const {parse} = require("@babel/parser")

const specifiers = new Set()
const pending = new Set(JSON.parse(fs.readFileSync(0, "utf8")))
const extensions = new Set([".js", ".mjs", ".cjs", ".jsx", ".ts", ".mts", ".cts", ".tsx"])
const root = process.cwd()
let indirect = false

function specifier(source, file) {
  if (source?.type !== "StringLiteral") {
    indirect = true
    return
  }
  const name = source.value
  if (["module", "node:module", "vm", "node:vm"].includes(name)) {
    indirect = true
    return
  }
  if (isBuiltin(name)) return
  if (name !== "." && name !== ".." && !name.startsWith("./") && !name.startsWith("../")) {
    specifiers.add(name)
    return
  }
  const target = createRequire(file).resolve(name)
  const relative = path.relative(root, target)
  const parts = relative.split(path.sep)
  // Source consumed outside the registered host/test paths must not silently
  // narrow the package fingerprint. A direct node_modules path can bypass
  // the bare-package review. JSON references are data and have no imports.
  if (parts.includes("node_modules") || !["src", "tools", "scripts", "resources", "tests"].includes(parts[0])) {
    indirect = true
  } else if (extensions.has(path.extname(target).toLowerCase())) {
    pending.add(target)
  } else if (path.extname(target).toLowerCase() !== ".json") {
    indirect = true
  }
}

function inspect(node, parent, file) {
  if (!node?.type || indirect) return
  switch (node.type) {
    case "ImportDeclaration":
    case "ExportNamedDeclaration":
    case "ExportAllDeclaration":
      if (node.source && node.importKind !== "type" && node.exportKind !== "type") specifier(node.source, file)
      break
    case "ImportExpression":
      specifier(node.source, file)
      break
    case "TSExternalModuleReference":
      specifier(node.expression, file)
      break
    case "MemberExpression":
    case "OptionalMemberExpression":
      if (node.object.name === "module" && (node.computed || node.property.name === "constructor") ||
          node.computed && ["require", "createRequire", "getBuiltinModule"].includes(node.property.value)) indirect = true
      break
    case "Identifier":
      if (node.name === "require") {
        if (parent.type === "CallExpression" && parent.callee === node) specifier(parent.arguments[0], file)
        else indirect = true
      }
      if (["createRequire", "getBuiltinModule", "eval", "Function"].includes(node.name)) indirect = true
      break
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const child of value) inspect(child, node, file)
    } else if (value?.type) inspect(value, node, file)
  }
}

for (const file of pending) {
  const extension = path.extname(file).toLowerCase()
  const plugins = []
  if ([".ts", ".cts", ".mts", ".tsx"].includes(extension)) plugins.push("typescript")
  if ([".jsx", ".tsx"].includes(extension)) plugins.push("jsx")
  const {program} = parse(fs.readFileSync(file, "utf8"), {
    sourceType: "unambiguous", createImportExpressions: true, plugins,
  })
  inspect(program, null, file)
  if (indirect) break
}
process.stdout.write(JSON.stringify(indirect ? null : [...specifiers].sort()))

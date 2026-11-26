// Discover product input sites for the validation inventory. Run from any directory.
const fs = require("node:fs")
const path = require("node:path")
const {execFileSync} = require("node:child_process")
const {parse} = require("@babel/parser")

const root = path.resolve(__dirname, "..")
const files = []
const sites = []
const counts = {}
const nativeControls = new Set(["a", "button", "canvas", "dialog", "form", "input", "option", "select", "textarea"])
const controlNames = /(?:Button|Checkbox|Switch|Toggle|Picker|Trigger|MenuItem|Combobox|Radio|Slider|Input|Textarea|Select|TabsTab|TreeItem|NumberField|PropertyChoice|PropertyColour|PropertyReset|CaptionText|InstanceName|ResizeHandle)$/
const bindingNames = /^(?:id|key|name|type|role|field|fields|scope|owner|element|mode|value|checked|defaultValue|label|title|placeholder|unit|presentation|spec|options|choices|disabled|readOnly|required|min|max|step|multiple|maxLength|tabIndex|contentEditable|draggable|aria-[\w-]+|data-field)$/
const behaviorProp = /^(?:on[A-Z]\w*|commit|cancel|submit|reset|edit|save|assign|apply|preview|change|restore|select|navigate|activate|toggle|open|pick|move|resize|remove|duplicate)$/
const registration = new Set(["addEventListener", "on", "once", "handle", "setWindowOpenHandler", "setPermissionRequestHandler", "observe", "subscribe"])
const nativeInput = /^(?:choosePath|watch|python|fetch|mountPersistent|http\.createServer|clipboard\.(?:read|readText|write|writeText)|ipcRenderer\.invoke|contextBridge\.exposeInMainWorld|dialog\.show\w+|(?:fs|module\.FS)\.(?:readFile|writeFile|open|rename)|JSON\.parse|\w+\.(?:json|arrayBuffer)|.+\.ccall|Object\.defineProperty)$/
const functions = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression", "ObjectMethod", "ClassMethod"])

function discover(directory) {
  for (const entry of fs.readdirSync(directory, {withFileTypes:true})) {
    const item = path.join(directory, entry.name)
    if (entry.isDirectory()) discover(item)
    else if (entry.isFile() && /\.[cm]?[jt]sx?$/.test(entry.name) && !/\.d\.ts$/.test(entry.name)) {
      files.push(path.relative(root, item).split(path.sep).join("/"))
    }
  }
}

function inspect(file) {
  const source = fs.readFileSync(path.join(root, file), "utf8")
  const plugins = []
  if (/\.[cm]?tsx?$/.test(file)) plugins.push("typescript")
  if (/\.[jt]sx$/.test(file)) plugins.push("jsx")
  const ast = parse(source, {sourceType:"unambiguous", plugins})

  // Excerpts provide a lookup key. The line and column identify the complete
  // original expression, including multiline JSX and bound callback bodies.
  function excerpt(node) {
    if (!node) return ""
    const text = source.slice(node.start, node.end).trim()
    return text.length > 200 ? text.slice(0, 199) + "…" : text
  }
  function name(node) {
    if (!node) return ""
    if (node.type === "Identifier" || node.type === "JSXIdentifier") return node.name
    if (node.type === "StringLiteral") return node.value
    return excerpt(node)
  }
  function record(node, owner, kind, name, details = {}) {
    sites.push({path:file, line:node.loc.start.line, column:node.loc.start.column + 1, owner, kind, name, ...details})
    counts[kind] = (counts[kind] || 0) + 1
  }
  function jsx(node, parent, owner, collection) {
    const tag = name(node.name)
    const attributes = []
    const bindings = {}
    const handlers = {}
    for (const attr of node.attributes) {
      if (attr.type === "JSXSpreadAttribute") {
        attributes.push("..." + excerpt(attr.argument))
        continue
      }
      const key = name(attr.name)
      attributes.push(key)
      const value = attr.value?.type === "JSXExpressionContainer" ? attr.value.expression : attr.value
      if (bindingNames.test(key)) bindings[key] = value ? excerpt(value) : true
      if (behaviorProp.test(key)) handlers[key] = {line:attr.loc.start.line, expression:excerpt(value)}
    }
    const role = node.attributes.find(attr => attr.name?.name === "role")?.value?.value
    const controlRole = ["button","checkbox","combobox","listbox","menuitem","option","radio","slider","spinbutton","switch","tab","textbox","treeitem"].includes(role)
    const kind = nativeControls.has(tag) || controlNames.test(tag) || controlRole ? "jsx-control"
      : Object.keys(handlers).length ? "jsx-handler"
      : /^[A-Z]/.test(tag) ? "jsx-component" : "jsx-element"
    const text = (parent.children || []).filter(child => child.type === "JSXText" && child.value.trim())
      .map(child => child.value.trim()).join(" ").slice(0, 200)
    record(node, owner, kind, tag, {attributes, ...(Object.keys(bindings).length && {bindings}),
      ...(Object.keys(handlers).length && {handlers}), ...(collection && {collection}), ...(text && {text})})
  }
  function walk(node, parent, owner, collection) {
    if (!node?.type) return
    if (functions.has(node.type)) {
      const assigned = parent?.type === "VariableDeclarator" ? parent.id
        : parent?.type === "ObjectProperty" ? parent.key
        : parent?.type === "AssignmentExpression" ? parent.left : undefined
      owner = name(node.id || node.key || assigned) || owner
      if (parent?.type === "CallExpression" && ["map", "flatMap", "forEach"].includes(name(parent.callee.property))) {
        collection = excerpt(parent.callee.object)
      }
    }
    if (node.type === "JSXOpeningElement") jsx(node, parent, owner, collection)
    if (["ObjectMethod", "ObjectProperty"].includes(node.type) && /^on[A-Z]/.test(name(node.key))) {
      record(node, owner, "callback-property", name(node.key))
    }
    if (node.type === "AssignmentExpression" && /^on[a-z]+$/.test(name(node.left.property))) {
      record(node, owner, "listener-assignment", name(node.left))
    }
    if (node.type === "CallExpression" || node.type === "OptionalCallExpression") {
      const callee = name(node.callee)
      const member = name(node.callee.property)
      let kind
      if (callee === "expose" && file === "src/studio/main/index.cjs") kind = "ipc-command"
      else if (node.callee.object?.object?.name === "window" && name(node.callee.object.property) === "studio") kind = "bridge-call"
      else if (registration.has(member)) kind = "listener"
      else if (nativeInput.test(callee)) kind = "boundary-call"
      if (kind) {
        const argument = node.arguments[callee === "Object.defineProperty" ? 1 : 0]
        record(node, owner, kind, callee, {event:excerpt(argument), ...(collection && {collection})})
      }
    }
    if (node.type === "ForOfStatement") {
      collection = excerpt(node.right)
      if (file === "src/studio/preload/bridge.cjs" && node.right.type === "ArrayExpression") {
        record(node, owner, "bridge-members", name(node.left), {members:node.right.elements.map(name)})
      }
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const child of value) if (child?.type) walk(child, node, owner, collection)
      } else if (value?.type) walk(value, node, owner, collection)
    }
  }
  walk(ast.program, null, "(module)", "")
}

discover(path.join(root, "src"))
files.sort().forEach(inspect)

// The build tool's Oxc parser provides an independent source-location check.
// Also expand the preload loop and reconcile it with the main process registrations.
function crosscheck() {
  const {parseSync} = require("rolldown/utils")
  const jsx = new Set()
  const bridge = new Set()
  const commands = new Set()
  const paths = fs.readdirSync(path.join(root, "src"), {recursive:true})
  for (const item of paths) {
    const file = "src/" + item.split(path.sep).join("/")
    if (!/\.[jt]sx$/.test(file) && !["src/studio/preload/bridge.cjs","src/studio/main/index.cjs"].includes(file)) continue
    const source = fs.readFileSync(path.join(root, file), "utf8")
    const parsed = parseSync(file, source)
    if (parsed.errors.length) throw Error("Oxc could not parse " + file)
    function visit(node, names) {
      if (node.type === "JSXOpeningElement") {
        const lines = source.slice(0, node.start).split("\n")
        jsx.add(file + ":" + lines.length + ":" + (lines.at(-1).length + 1))
      }
      if (node.type === "ForOfStatement" && node.right.type === "ArrayExpression") {
        names = node.right.elements.map(member => member?.value)
      }
      if (node.type === "CallExpression") {
        const arg = node.arguments[0]
        if (file === "src/studio/main/index.cjs" && node.callee.name === "expose") commands.add(arg.value)
        if (file === "src/studio/preload/bridge.cjs" && node.callee.object?.name === "ipcRenderer" && node.callee.property?.name === "invoke") {
          if (typeof arg.value === "string" && arg.value.startsWith("studio:")) bridge.add(arg.value.slice(7))
          else if (arg.left?.value === "studio:" && names) for (const member of names) bridge.add(member)
          else throw Error("Unresolved preload invocation at " + file + ":" + node.start)
        }
      }
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) {
          for (const child of value) if (child?.type) visit(child, names)
        } else if (value?.type) visit(value, names)
      }
    }
    visit(parsed.program)
  }
  const babel = new Set(sites.filter(site => site.kind.startsWith("jsx-")).map(site => [site.path, site.line, site.column].join(":")))
  const differences = {missing:[...jsx].filter(key => !babel.has(key)), unexpected:[...babel].filter(key => !jsx.has(key)),
    unmatchedCommands:[...commands].filter(key => !bridge.has(key)), unmatchedBridge:[...bridge].filter(key => !commands.has(key))}
  if (!jsx.size || !commands.size || Object.values(differences).some(items => items.length)) process.exitCode = 1
  return {evidence:"source-discovery", babel:babel.size, oxc:jsx.size, ipc:commands.size, bridge:bridge.size, ...differences}
}

const boundaries = JSON.parse(execFileSync("python", [path.join(__dirname, "control_sources.py")], {encoding:"utf8"}))
for (const site of boundaries.sites) {
  sites.push(site)
  counts[site.kind] = (counts[site.kind] || 0) + 1
}
const result = process.argv.includes("--check") ? crosscheck() : {
  schema:1, evidence:"source-discovery", files:[...files, ...boundaries.files].sort(), boundaryFiles:boundaries.files, counts, sites,
}
process.stdout.write(JSON.stringify(result) + "\n")

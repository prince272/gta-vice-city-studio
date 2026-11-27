import {readFileSync} from "node:fs"
import {fileURLToPath} from "node:url"
import {runnerImport} from "vite"

const moduleAt = path => runnerImport(fileURLToPath(new URL(path, import.meta.url)), {configFile: false})
const catalogue = path => JSON.parse(readFileSync(new URL(`../resources/catalogue/${path}.json`, import.meta.url)))
const [{module: document}, {module: navigation}, {module: preview}] = await Promise.all([
  moduleAt("../src/core/menu-document.ts"),
  moduleAt("../src/core/navigation-graph.ts"),
  moduleAt("../src/core/standard-menu-preview.ts"),
])

const screens = [...catalogue("wasm-menus").screens, catalogue("hud-bank-captions").screen]
const rows = document.documentRows(screens, "")
const owners = [...rows.values()].filter(row => row.screen).map(row => ({
  id: row.id, screen: row.screen.id, name: row.label, kind: row.kind,
  type: document.rowDescriptor(row), parent: row.parent ?? null,
  children: row.children, source: row.part?.source ?? row.entry?.captionKey ?? row.hudCaption?.source ?? row.screen.titleKey,
  entry: row.entry, readouts: document.sourceProperties(row),
  rendererRole: preview.standardMenuTextRole(row.id),
}))
const states = Object.fromEntries(screens.flatMap(({id}) => {
  const samples = preview.promptStates(id)
  return samples ? [[id, samples]] : []
}))

process.stdout.write(JSON.stringify({owners, states, navigation: navigation.navigationGraph(screens, rows)}))

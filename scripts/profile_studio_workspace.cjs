// Run from the checkout being measured. The fixture uses synthetic authored instances.
const assert = require("node:assert/strict")
const {writeFileSync} = require("node:fs")
const {Session} = require("node:inspector")
const path = require("node:path")
const {performance} = require("node:perf_hooks")

const root = process.cwd()
const {restoreDocuments} = require(path.join(root, "src/studio/main/workspace.cjs"))
const screens = require(path.join(root, "resources/catalogue/wasm-menus.json")).screens
const main = "MENUPAGE_START_MENU"
const row = screens.find(screen => screen.id === main).entries[0].id
const samples = 600

async function run() {
  const profilePath = process.argv[2]
  const session = new Session()
  const post = method => new Promise((resolve, reject) =>
    session.post(method, (error, result) => error ? reject(error) : resolve(result)))
  const timings = []
  for (const count of [0, 250, 2000]) {
    const instances = Object.fromEntries(Array.from({length: count}, (_, index) =>
      [main + "/instance/" + index.toString(16).padStart(32, "0"),
        {preset: ["container", "image", "text", "button"][index % 4], screen: main}]))
    const owner = Object.keys(instances).at(-1) ?? main + "/image/vc_logo"
    const authored = {instances, sharedDesigns: {}}
    for (const draft of [false, true]) {
      const state = {tabs: [main], active: main, selection: {[main]: owner},
        numericDrafts: draft ? {[owner]: {"core.name": "draft"}, [row]: {"layout.x": "32+"}} : {}}
      const restore = () => restoreDocuments(state, screens, authored)
      assert.deepEqual(restore().numericDrafts, state.numericDrafts)
      for (let i = 0; i < 120; i++) restore()
      const cpu = process.cpuUsage()
      const elapsed = []
      for (let i = 0; i < samples; i++) {
        const start = performance.now()
        restore()
        elapsed.push(performance.now() - start)
      }
      const {user, system} = process.cpuUsage(cpu)
      if (profilePath && count === 2000 && draft) {
        session.connect()
        await post("Profiler.enable")
        await post("Profiler.start")
        for (let i = 0; i < 120; i++) restore()
        const {profile} = await post("Profiler.stop")
        writeFileSync(profilePath, JSON.stringify(profile))
        session.disconnect()
      }
      elapsed.sort((a,b) => a - b)
      const quantile = p => elapsed[Math.ceil(samples * p) - 1]
      timings.push({screens: screens.length, instances: count, draft, samples, medianMs: quantile(.5),
        p95Ms: quantile(.95), p99Ms: quantile(.99), totalCpuMs: (user + system) / 1000})
    }
  }
  console.log(JSON.stringify(timings, null, 2))
}
run().catch(error => { console.error(error); process.exitCode = 1 })

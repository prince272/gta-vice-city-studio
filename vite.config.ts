import path from "node:path"
import {readFileSync} from "node:fs"
import { defineConfig } from "vite"
import tailwindcss from "@tailwindcss/vite"

export default defineConfig({
  root: "src/studio/renderer",
  base: "./",
  plugins: [tailwindcss(), {
    name:"source-built-design-presenter",
    generateBundle(){
      this.emitFile({type:"asset",fileName:"presentation/studio-design.mjs",
        source:readFileSync("out/game-builds/wasm-release/src/studio-design.mjs")})
    },
  }],
  resolve: { alias: { "@": path.resolve("src/studio/renderer") } },
  build: { outDir: path.resolve("out/studio-build/renderer"), emptyOutDir: true },
})

import path from "node:path"
import { defineConfig } from "vite"

export default defineConfig({
  root: "src/studio/runtime-host/guest", base: "./",
  build: { outDir: path.resolve("out/studio-build/guest"), emptyOutDir: true },
})

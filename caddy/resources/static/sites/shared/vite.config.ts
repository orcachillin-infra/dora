import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  build: {
    // don't wipe dist/ — the scss build lives there too
    emptyOutDir: false,
    lib: {
      entry: {
        terminal: resolve(__dirname, "src/ts/terminal.ts"),
        ui: resolve(__dirname, "src/ts/ui.ts"),
      },
      formats: ["es"],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
  },
});
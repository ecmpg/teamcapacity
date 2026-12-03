import { defineConfig } from "vite";

export default defineConfig({
  publicDir: false,
  build: {
    emptyOutDir: false,
    target: "node18",
    minify: false,
    lib: {
      entry: "src/teams.ts",
      formats: ["es"],
      fileName: () => "teams.mjs",
    },
  },
});

import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  root: "src",
  base: "./",
  build: {
    outDir: resolve("dist"),
    emptyOutDir: true,
    target: "es2020",
  },
});

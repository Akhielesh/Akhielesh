import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

const apiTarget = process.env.ADMINAK_API ?? "http://127.0.0.1:8787";

export default defineConfig({
  root: "web",
  // Relative asset URLs: the server adds <base href> for wherever the console is mounted (/ or /adminak/).
  base: "./",
  publicDir: "public",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@shared": fileURLToPath(new URL("./src/shared", import.meta.url)) },
  },
  build: {
    outDir: "../dist/web",
    emptyOutDir: true,
    sourcemap: false,
    // The map engine (Site analytics page only, loaded on demand) is one 950 kB file.
    chunkSizeWarningLimit: 1000,
  },
  server: {
    port: 5173,
    proxy: {
      "/api": apiTarget,
      "/calendar": apiTarget,
      "/healthz": apiTarget,
    },
  },
});

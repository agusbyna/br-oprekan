import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pkg from "./package.json" with { type: "json" };

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [
    preact(),
    tailwindcss(),
  ],
  // inject package.json version so the UI badge never goes stale
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  root: path.resolve(__dirname, "src/ui"),
  publicDir: path.resolve(__dirname, "src/ui/public"),
  build: {
    outDir: path.resolve(__dirname, "dist/ui"),
    emptyOutDir: true,
    // light-dark() is Baseline since 2026; keep it in the output instead of
    // letting lightningcss polyfill it with a prefers-color-scheme media query.
    cssTarget: ["chrome123", "safari17.5", "firefox120"],
  },
  server: {
    port: 5173,
    proxy: {
      "/v1": "http://127.0.0.1:17070",
      "/bansos": "http://127.0.0.1:17070",
      "/healthz": "http://127.0.0.1:17070",
    },
  },
});

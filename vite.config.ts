/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("./public/version.json", import.meta.url), "utf8"));

// Die Seite wird unter https://<nutzer>.github.io/Abgefahren/ ausgeliefert, daher der Basispfad.
export default defineConfig({
  base: "/Abgefahren/",
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { outDir: "dist", sourcemap: false },
  test: { environment: "jsdom", include: ["src/**/*.test.ts"] }
});

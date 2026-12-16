import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Only maps the "@/" import alias from tsconfig.json; everything else is Vitest's default.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
});

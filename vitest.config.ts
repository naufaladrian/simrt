import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": resolve(process.cwd(), "src"),
      // Penanda khusus Server Component tidak dapat dijalankan di Node biasa.
      "server-only": resolve(process.cwd(), "node_modules/server-only/empty.js"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    setupFiles: ["./src/db/setup-env.ts"],
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});

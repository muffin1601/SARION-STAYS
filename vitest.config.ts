import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { environment: "jsdom", setupFiles: ["./tests/setup.ts"], exclude: ["tests/e2e/**", "node_modules/**"] },
  resolve: { alias: { "@": `${import.meta.dirname}/src`, "server-only": `${import.meta.dirname}/tests/server-only.ts` } },
});

import { defineConfig } from "vitest/config"
import path from "node:path"

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    globalSetup: "./tests/global-setup.ts",
    env: { DATABASE_URL: "file:../storage/test.db", APP_SECRET: "test-secret-test-secret-test-secret-1234", APP_URL: "http://localhost:3000", PAYMENTS_TEST_MODE: "1" },
    fileParallelism: false,
  },
})

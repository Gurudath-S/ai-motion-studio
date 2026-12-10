import { defineConfig } from "vitest/config";
import { narrationServer } from "./scripts/narration/server.ts";

export default defineConfig({
  plugins: [narrationServer()],
  server: { watch: { ignored: ["**/output/**", "**/.tools/**"] } },
  test: { include: ["tests/**/*.test.ts"] },
});

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: [
      "**/node_modules/**",
      "**/dist/**",
      "verification/**",
      "tests/fixtures/**",
      "plugin/bundle/**",
    ],
  },
});

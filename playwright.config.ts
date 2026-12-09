import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  use: { baseURL: "http://localhost:4173", trace: "on-first-retry" },
  webServer: { command: "npm run build:preview && npx vite preview --port 4173 --strictPort", port: 4173, reuseExistingServer: true },
});

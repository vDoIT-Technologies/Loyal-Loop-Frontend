// Regenerates typed API client + TanStack Query hooks from the backend's OpenAPI doc
// (backend builds it from Zod schemas via zod-to-openapi). Run: npm run gen:api
import { defineConfig } from "orval";

export default defineConfig({
  loyalloop: {
    input: process.env.OPENAPI_URL ?? "http://localhost:4000/api/v1/openapi.json",
    output: {
      mode: "tags-split",
      target: "src/api/generated",
      client: "react-query",
      override: { mutator: { path: "src/api/orval-mutator.ts", name: "orvalFetch" } },
    },
  },
});

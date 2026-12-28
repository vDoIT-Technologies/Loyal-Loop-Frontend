import "@testing-library/jest-dom/vitest";
import { mockFetch } from "@/mocks/http";

// Tests run offline: fetch is answered by the in-memory API in src/mocks. The app itself never imports it.
globalThis.fetch = mockFetch as typeof fetch;

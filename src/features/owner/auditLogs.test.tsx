import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, setAccessToken } from "@/api/client";
import { auditLogsQuerySchema, type Session } from "@/api/types";
import { AuthProvider } from "@/auth/AuthProvider";
import Activity from "./Activity";

function renderPage(el: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <AuthProvider>{el}</AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function loginAs(email: string, password = "demo1234") {
  const s = await api.post<Session>("/auth/login", { email, password });
  setAccessToken(s.access_token);
  sessionStorage.setItem("ll.user", JSON.stringify(s.user));
  return s;
}

beforeEach(async () => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
  setAccessToken(null);
  sessionStorage.clear();
  await api.post("/dev/reset");
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("AuditLog query schema", () => {
  it("validates page >= 1 and limit 1..100", () => {
    expect(auditLogsQuerySchema.safeParse({ page: 1, limit: 10 }).success).toBe(true);
    expect(auditLogsQuerySchema.safeParse({ page: 0, limit: 10 }).success).toBe(false);
    expect(auditLogsQuerySchema.safeParse({ page: 1, limit: 101 }).success).toBe(false);
  });
});

describe("Activity Audit Log live integration (BE-046)", () => {
  it("displays newly recorded shop audit entries newest-first and opens full detail modal", async () => {
    await loginAs("owner@demo.in");

    // Generate two audit entries cleanly via live endpoints
    await api.patch("/shop", { name: "Brew & Bake Updated" });
    await api.put("/loyalty-rule", {
      points_per_100_rupees: 8,
      min_bill_paise: 10000,
      expiry_days: 365,
      welcome_bonus: 50,
      referral_bonus: 100,
      birthday_bonus: 100,
      max_bill_paise: 2_000_000,
      staff_daily_points_limit: 5000,
    });

    renderPage(<Activity />);

    expect(await screen.findByText("rule.update")).toBeInTheDocument();
    expect(screen.getByText("shop.update")).toBeInTheDocument();
    expect(screen.getAllByText("Asha Rao").length).toBeGreaterThanOrEqual(2);

    // Inspect rule.update details dialog
    fireEvent.click(screen.getByRole("button", { name: "Inspect rule.update entry" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Audit entry details");
    expect(dialog).toHaveTextContent(/loyalty_rules/i);
    expect(dialog).toHaveTextContent(/"points_per_100_rupees": 8/);
  });

  it("supports backend UUID IDs, 200-entry cap note, and server pagination", async () => {
    await loginAs("owner@demo.in");
    const origGet = api.get.bind(api);
    const getSpy = vi.spyOn(api, "get").mockImplementation((path, query) => {
      if (path === "/audit-logs") {
        const page = Number(query?.page ?? 1);
        return Promise.resolve({
          items: [
            {
              id: `00000000-0000-4000-8000-00000000000${page}`,
              shop_id: "00000000-0000-4000-8000-000000000001",
              user_id: "00000000-0000-4000-8000-000000000022",
              user_name: "Asha Rao",
              action: page === 1 ? "points.adjust" : "members.export",
              entity: page === 1 ? "points_ledger" : "members",
              entity_id: `ent-${page}`,
              before: page === 1 ? { points: 100 } : null,
              after: page === 1 ? { points: 150 } : { rows: 12 },
              ip: "127.0.0.1",
              request_id: "req-1",
              created_at: new Date().toISOString(),
            },
          ],
          page,
          limit: 10,
          total: 200,
          total_pages: 20,
        });
      }
      return origGet(path, query);
    });

    renderPage(<Activity />);

    expect(await screen.findByText("points.adjust")).toBeInTheDocument();
    expect(screen.getByText("Showing up to the latest 200 audit log entries for your shop.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    await waitFor(() =>
      expect(getSpy).toHaveBeenCalledWith("/audit-logs", { page: 2, limit: 10 }),
    );
    expect(await screen.findByText("members.export")).toBeInTheDocument();
  });
});

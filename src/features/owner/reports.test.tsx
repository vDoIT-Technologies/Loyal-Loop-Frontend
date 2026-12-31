import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { Toaster, toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, setAccessToken } from "@/api/client";
import type { Session } from "@/api/types";
import { AuthProvider } from "@/auth/AuthProvider";
import { SEED } from "@/mocks/db/seed";
import { getDb } from "@/mocks/db/store";
import Customers from "./Customers";
import Dashboard from "./Dashboard";
import Settings from "./Settings";

function renderPage(el: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <AuthProvider>
          {el}
          <Toaster />
        </AuthProvider>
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
  Object.defineProperty(URL, "createObjectURL", { writable: true, value: vi.fn(() => "blob:mock-csv") });
  Object.defineProperty(URL, "revokeObjectURL", { writable: true, value: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  setAccessToken(null);
  sessionStorage.clear();
  await api.post("/dev/reset");
});

afterEach(() => {
  toast.dismiss();
  vi.restoreAllMocks();
});

describe("Reports, CSV Export & Weekly Email Preference (Point D)", () => {
  it("loads Dashboard KPIs, handles empty top customers, and retries failed dashboard fetch", async () => {
    await loginAs("owner@demo.in");
    const origGet = api.get.bind(api);
    let failDash = true;

    vi.spyOn(api, "get").mockImplementation((path, query) => {
      if (path === "/reports/dashboard") {
        if (failDash) {
          failDash = false;
          return Promise.reject(new Error("Dashboard unavailable"));
        }
        return Promise.resolve({
          members: 5,
          active_30d: 2,
          repeat_rate: 0.4,
          points_issued_30d: 100,
          points_redeemed_30d: 20,
          revenue_30d_paise: 50000,
          wallet_balance_paise: 99160,
          daily: [],
          top_customers: [],
          campaigns: [],
        });
      }
      return origGet(path, query);
    });

    renderPage(<Dashboard />);
    expect(await screen.findByText("Dashboard unavailable")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No customer visits recorded yet.")).toBeInTheDocument();
  });

  it("exports UTF-8 CSV on Growth/Multi-outlet and locks CSV export on Basic plan", async () => {
    await loginAs("owner@demo.in");
    const getSpy = vi.spyOn(api, "get");

    renderPage(<Dashboard />);
    const exportBtn = await screen.findByRole("button", { name: "Export CSV" });
    await waitFor(() => expect(exportBtn).toBeEnabled());
    fireEvent.click(exportBtn);

    await waitFor(() => expect(getSpy).toHaveBeenCalledWith("/reports/members.csv"));
    expect(await screen.findByText("Members CSV exported")).toBeInTheDocument();
    expect(URL.createObjectURL).toHaveBeenCalled();

    // Customers page also exports CSV
    renderPage(<Customers />);
    const custExport = (await screen.findAllByRole("button", { name: "Export CSV" })).at(-1)!;
    fireEvent.click(custExport);
    await waitFor(() => expect(getSpy).toHaveBeenCalledWith("/reports/members.csv"));

    // Basic plan (Glow Salon): UI locks button with upgrade prompt & API rejects with plan_limit
    await loginAs("glow@demo.in");
    await expect(api.get("/reports/members.csv")).rejects.toMatchObject({ status: 403, code: "plan_limit" });

    renderPage(<Dashboard />);
    expect(await screen.findByRole("button", { name: /Export CSV \(Growth\+\)/i })).toBeDisabled();
    expect(screen.getByText(/Upgrade plan/i)).toBeInTheDocument();
  });

  it("loads and toggles Weekly summary email subscription in Settings and handles errors", async () => {
    await loginAs("owner@demo.in");
    const origGet = api.get.bind(api);
    let failGet = true;

    vi.spyOn(api, "get").mockImplementation((path, query) => {
      if (path === "/reports/weekly-summary/subscription" && failGet) {
        failGet = false;
        return Promise.reject(new Error("Could not load email preference"));
      }
      return origGet(path, query);
    });
    const patchSpy = vi.spyOn(api, "patch");

    renderPage(<Settings />);
    expect(await screen.findByText("Could not load email preference")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    const toggle = await screen.findByRole("switch", { name: /Subscribed · Monday morning summary on/i });
    expect(toggle).toHaveAttribute("aria-checked", "true");

    // Toggle off
    fireEvent.click(toggle);
    await waitFor(() =>
      expect(patchSpy).toHaveBeenCalledWith("/reports/weekly-summary/subscription", { subscribed: false }),
    );
    expect(await screen.findByText("Weekly summary emails turned off")).toBeInTheDocument();
    expect(getDb().tables.users.find((u) => u.id === SEED.owner)?.weekly_summary_subscribed).toBe(false);

    // Toggle back on
    fireEvent.click(screen.getByRole("switch", { name: /Unsubscribed · no Monday emails/i }));
    await waitFor(() =>
      expect(patchSpy).toHaveBeenCalledWith("/reports/weekly-summary/subscription", { subscribed: true }),
    );
    expect(await screen.findByText("Weekly summary emails turned on")).toBeInTheDocument();
  });
});

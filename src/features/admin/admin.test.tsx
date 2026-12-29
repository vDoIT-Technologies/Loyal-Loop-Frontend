import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, setAccessToken } from "@/api/client";
import {
  adminMessagePricingFormSchema,
  adminPlansFormSchema,
  adminUpdatePricingPayloadSchema,
  adminUpdateShopSchema,
  ApiError,
  type Session,
} from "@/api/types";
import { AuthProvider } from "@/auth/AuthProvider";
import AdminPricing from "./AdminPricing";
import AdminShops from "./AdminShops";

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

async function loginAsAdmin() {
  const s = await api.post<Session>("/auth/login", { email: "admin@loyalloop.in", password: "admin1234" });
  setAccessToken(s.access_token);
  sessionStorage.setItem("ll.user", JSON.stringify(s.user));
  return s;
}

beforeEach(async () => {
  globalThis.ResizeObserver ??= class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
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

describe("Super Admin Zod validation schemas", () => {
  it("validates adminUpdateShopSchema", () => {
    expect(adminUpdateShopSchema.safeParse({ status: "suspended" }).success).toBe(true);
    expect(adminUpdateShopSchema.safeParse({ status: "active", ai_enabled: true }).success).toBe(true);
    expect(adminUpdateShopSchema.safeParse({ ai_enabled: false }).success).toBe(true);
    expect(adminUpdateShopSchema.safeParse({}).success).toBe(false);
    expect(adminUpdateShopSchema.safeParse({ status: "trial" }).success).toBe(false);
    expect(adminUpdateShopSchema.safeParse({ status: "past_due" }).success).toBe(false);
  });

  it("validates adminMessagePricingFormSchema and adminPlansFormSchema", () => {
    expect(
      adminMessagePricingFormSchema.safeParse({
        utility_rupees: "0.20",
        marketing_rupees: "1.10",
        authentication_rupees: "0.18",
      }).success,
    ).toBe(true);
    expect(
      adminMessagePricingFormSchema.safeParse({
        utility_rupees: "-1",
        marketing_rupees: "1.234",
        authentication_rupees: "",
      }).success,
    ).toBe(false);

    expect(
      adminPlansFormSchema.safeParse({
        plans: [{ code: "basic", name: "Basic", price_rupees: "299", max_outlets: 1, active: true }],
      }).success,
    ).toBe(true);
    expect(
      adminPlansFormSchema.safeParse({
        plans: [{ code: "basic", name: "", price_rupees: "299", max_outlets: 0, active: true }],
      }).success,
    ).toBe(false);

    expect(adminUpdatePricingPayloadSchema.safeParse({}).success).toBe(false);
    expect(adminUpdatePricingPayloadSchema.safeParse({ pricing: {} }).success).toBe(false);
    expect(adminUpdatePricingPayloadSchema.safeParse({ plans: [{ code: "basic" }] }).success).toBe(false);
  });
});

describe("AdminShops integration (BE-052)", () => {
  it("loads stats & shops, toggles AI, and suspends/reactivates while restoring pre-suspension status", async () => {
    await loginAsAdmin();
    const patchSpy = vi.spyOn(api, "patch");

    renderPage(<AdminShops />);

    expect(await screen.findByText("Brew & Bake Café")).toBeInTheDocument();
    expect(screen.getByText("Glow Salon")).toBeInTheDocument();

    // Glow Salon starts on "trial" in seeded data (newest first -> row 0); suspending marks it "suspended",
    // and reactivating restores "trial" instead of forcing "active".
    const glowSwitch = screen.getByRole("switch", { name: "Toggle AI writer for Glow Salon" });
    expect(glowSwitch).toHaveAttribute("aria-checked", "false");
    fireEvent.click(glowSwitch);

    await waitFor(() =>
      expect(patchSpy).toHaveBeenCalledWith(expect.stringMatching(/^\/admin\/shops\//), { ai_enabled: true }),
    );
    await waitFor(() => expect(glowSwitch).toHaveAttribute("aria-checked", "true"));

    const suspendButtons = screen.getAllByRole("button", { name: "Suspend" });
    fireEvent.click(suspendButtons[0]);

    // Clicking Suspend opens confirmation dialog without calling PATCH yet
    expect(await screen.findByText("Suspend Glow Salon?")).toBeInTheDocument();
    expect(patchSpy).not.toHaveBeenCalledWith(expect.stringMatching(/^\/admin\/shops\//), { status: "suspended" });

    // Cancel aborts suspension without mutating
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Suspend Glow Salon?")).not.toBeInTheDocument());
    expect(patchSpy).not.toHaveBeenCalledWith(expect.stringMatching(/^\/admin\/shops\//), { status: "suspended" });

    // Re-open Suspend and confirm
    fireEvent.click(screen.getAllByRole("button", { name: "Suspend" })[0]);
    expect(await screen.findByText("Suspend Glow Salon?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm suspend" }));

    await waitFor(() =>
      expect(patchSpy).toHaveBeenCalledWith(expect.stringMatching(/^\/admin\/shops\//), { status: "suspended" }),
    );
    await waitFor(() => expect(screen.queryByText("Suspend Glow Salon?")).not.toBeInTheDocument());

    const reactivateBtn = await screen.findByRole("button", { name: "Reactivate" });
    fireEvent.click(reactivateBtn);

    await waitFor(() =>
      expect(patchSpy).toHaveBeenCalledWith(expect.stringMatching(/^\/admin\/shops\//), { status: "active" }),
    );
    await waitFor(() => expect(screen.queryByRole("button", { name: "Reactivate" })).not.toBeInTheDocument());
    expect(screen.getByText("trial")).toBeInTheDocument();
  });

  it("shows error state with Retry button when admin endpoints fail", async () => {
    await loginAsAdmin();
    const origGet = api.get.bind(api);
    let fail = true;
    vi.spyOn(api, "get").mockImplementation((path, query) => {
      if (fail && path === "/admin/shops") {
        return Promise.reject(new ApiError(500, "internal", "Unable to load shops"));
      }
      return origGet(path, query);
    });

    renderPage(<AdminShops />);

    expect(await screen.findByText("Unable to load shops")).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Brew & Bake Café")).toBeInTheDocument();
  });
});

describe("AdminPricing integration (BE-053)", () => {
  it("validates message prices & plans on client and persists valid updates via PUT /admin/pricing", async () => {
    await loginAsAdmin();
    const putSpy = vi.spyOn(api, "put");

    renderPage(<AdminPricing />);

    const utilInput = (await screen.findByLabelText("Utility (receipts, welcome) ₹")) as HTMLInputElement;
    const mktInput = screen.getByLabelText("Marketing (campaigns, birthdays) ₹") as HTMLInputElement;
    const authInput = screen.getByLabelText("Authentication (redemption OTPs — not active yet) ₹") as HTMLInputElement;

    expect(utilInput.value).toBe("0.20");
    expect(mktInput.value).toBe("1.10");
    expect(authInput.value).toBe("0.18");
    expect(screen.getByText(/Not active yet — backend still charges utility pricing/i)).toBeInTheDocument();

    // Invalid message price blocks submission before hitting backend
    fireEvent.change(mktInput, { target: { value: "-5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save pricing" }));
    expect(await screen.findByText(/Enter a valid amount in ₹/i)).toBeInTheDocument();
    expect(putSpy).not.toHaveBeenCalled();

    // Valid update (including authentication_paise) sends exact integer paise
    fireEvent.change(mktInput, { target: { value: "1.25" } });
    fireEvent.change(authInput, { target: { value: "0.22" } });
    fireEvent.click(screen.getByRole("button", { name: "Save pricing" }));

    await waitFor(() =>
      expect(putSpy).toHaveBeenCalledWith("/admin/pricing", {
        pricing: { utility_paise: 20, marketing_paise: 125, authentication_paise: 22 },
      }),
    );

    // Invalid plan outlets (< 1) shows inline error in reserved space
    const basicOutlets = screen.getAllByLabelText("Max outlets")[0] as HTMLInputElement;
    fireEvent.change(basicOutlets, { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Save plans" }));
    const errEl = await screen.findByText("At least 1 outlet is required");
    expect(errEl.className).toMatch(/\bmin-h-4\b/);

    // Fix without blurring first and immediately click Save plans -> saves on first click
    fireEvent.change(basicOutlets, { target: { value: "2" } });
    const basicPrice = screen.getAllByLabelText("Monthly price (₹ / shop)")[0] as HTMLInputElement;
    fireEvent.change(basicPrice, { target: { value: "349" } });
    fireEvent.click(screen.getByRole("button", { name: "Save plans" }));

    await waitFor(() =>
      expect(putSpy).toHaveBeenCalledWith(
        "/admin/pricing",
        expect.objectContaining({
          plans: expect.arrayContaining([
            expect.objectContaining({ code: "basic", price_paise: 34900, max_outlets: 2 }),
          ]),
        }),
      ),
    );
  });

  it("shows Retry on GET /admin/pricing failure and recovers", async () => {
    await loginAsAdmin();
    const origGet = api.get.bind(api);
    let fail = true;
    vi.spyOn(api, "get").mockImplementation((path, query) => {
      if (fail && path === "/admin/pricing") {
        return Promise.reject(new ApiError(500, "pricing_unavailable", "Platform pricing is not configured"));
      }
      return origGet(path, query);
    });

    renderPage(<AdminPricing />);
    expect(await screen.findByText("Platform pricing is not configured")).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByLabelText("Utility (receipts, welcome) ₹")).toBeInTheDocument();
  });
});

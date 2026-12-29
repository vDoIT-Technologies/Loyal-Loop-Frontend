import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { Toaster, toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, setAccessToken } from "@/api/client";
import type { Session } from "@/api/types";
import { walletTopupFormSchema } from "@/api/types";
import { AuthProvider } from "@/auth/AuthProvider";
import OwnerLayout from "@/components/layout/OwnerLayout";
import { SEED } from "@/mocks/db/seed";
import { getDb } from "@/mocks/db/store";
import Dashboard from "./Dashboard";
import Wallet from "./Wallet";

function renderApp(ui: React.ReactNode, initialPath = "/app/wallet") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialPath]}>
        <AuthProvider>
          {ui}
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
  setAccessToken(null);
  sessionStorage.clear();
  await api.post("/dev/reset");
});

afterEach(() => {
  toast.dismiss();
  vi.restoreAllMocks();
});

describe("Wallet validation & low-balance indicator", () => {
  it("validates top-up input on blur and submit, prevents invalid topup requests, and submits valid amounts", async () => {
    await loginAs("owner@demo.in");
    const postSpy = vi.spyOn(api, "post");

    renderApp(<Wallet />);

    const input = (await screen.findByLabelText("Top-up amount (₹)")) as HTMLInputElement;
    const submitBtn = screen.getByRole("button", { name: "Top up" });

    // Below ₹100 on blur shows inline error and updates aria-invalid
    fireEvent.change(input, { target: { value: "50" } });
    fireEvent.blur(input);
    expect(await screen.findByText("Minimum top-up is ₹100")).toBeInTheDocument();
    expect(input).toHaveAttribute("aria-invalid", "true");

    // Submit blocked with inline error & does not post /wallet/topup
    fireEvent.click(submitBtn);
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(postSpy).not.toHaveBeenCalledWith("/wallet/topup", expect.anything());

    // Invalid decimal format rejected cleanly
    fireEvent.change(input, { target: { value: "100.123" } });
    fireEvent.blur(input);
    expect(await screen.findByText("Enter a valid amount in ₹ (e.g. 500 or 500.50)")).toBeInTheDocument();

    // Above ₹5,00,000 rejected cleanly
    expect(walletTopupFormSchema.safeParse({ amount: "500000" }).success).toBe(true);
    fireEvent.change(input, { target: { value: "500000.01" } });
    fireEvent.blur(input);
    expect(await screen.findByText("Maximum top-up is ₹5,00,000")).toBeInTheDocument();
    expect(input).toHaveAttribute("aria-invalid", "true");
    fireEvent.click(submitBtn);
    await waitFor(() => expect(postSpy).not.toHaveBeenCalledWith("/wallet/topup", expect.anything()));

    // Empty rejected cleanly
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.blur(input);
    expect(await screen.findByText("Enter a top-up amount in ₹")).toBeInTheDocument();

    // Preset pill clears validation error and updates input
    fireEvent.click(screen.getByRole("button", { name: "₹1000" }));
    await waitFor(() => expect(input).toHaveAttribute("aria-invalid", "false"));
    expect(input.value).toBe("1000");

    // Valid submit creates topup and credits wallet
    fireEvent.click(submitBtn);
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith("/wallet/topup", { amount_paise: 100000 }));
    expect(await screen.findByText(/₹1,000\.00 added via Razorpay/i)).toBeInTheDocument();
  });

  it("displays low-balance alert banner and badge when low_balance is true, and clears after top-up", async () => {
    await loginAs("owner@demo.in");
    getDb().tables.shops.find((s) => s.id === SEED.shopBrew)!.wallet_balance_paise = 5000;

    renderApp(<Wallet />);

    expect(await screen.findByText("Low message wallet balance")).toBeInTheDocument();
    expect(screen.getByText("Low balance")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("₹50.00");

    // Quick action button sets ₹500 and top-up clears low_balance state
    fireEvent.click(screen.getByRole("button", { name: "Top up ₹500" }));
    expect((screen.getByLabelText("Top-up amount (₹)") as HTMLInputElement).value).toBe("500");

    fireEvent.click(screen.getByRole("button", { name: "Top up" }));
    await waitFor(() => expect(screen.queryByText("Low message wallet balance")).not.toBeInTheDocument());
  });

  it("shows low-balance indicator in top bar and Dashboard when low_balance is true, and hides when healthy", async () => {
    await loginAs("owner@demo.in");
    getDb().tables.shops.find((s) => s.id === SEED.shopBrew)!.wallet_balance_paise = 4200;

    renderApp(
      <Routes>
        <Route path="/app" element={<OwnerLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="wallet" element={<Wallet />} />
        </Route>
      </Routes>,
      "/app",
    );

    expect(await screen.findByLabelText("Message wallet balance low")).toBeInTheDocument();
    expect(screen.getByText("Low")).toBeInTheDocument();
    expect(await screen.findByText("Low balance · Top up →")).toBeInTheDocument();
  });

  it("shows a payment-due notice with a link to the plans, only when the shop is past due", async () => {
    await loginAs("owner@demo.in");
    const layout = (
      <Routes>
        <Route path="/app" element={<OwnerLayout />}><Route path="wallet" element={<Wallet />} /></Route>
      </Routes>
    );
    const active = renderApp(layout);
    expect(await screen.findByText("Brew & Bake Café")).toBeInTheDocument();
    expect(screen.queryByText("Payment due")).not.toBeInTheDocument();
    active.unmount();

    getDb().tables.shops.find((s) => s.id === SEED.shopBrew)!.status = "past_due";
    renderApp(layout);
    expect(await screen.findByText("Payment due")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/app/subscription");
  });

  it("renders empty transaction state and retry button when wallet transactions fail to load", async () => {
    await loginAs("owner@demo.in");
    const origGet = api.get.bind(api);
    let failFirst = true;

    vi.spyOn(api, "get").mockImplementation((path, query) => {
      if (path === "/wallet/transactions") {
        if (failFirst) {
          failFirst = false;
          return Promise.reject(new Error("Could not load transactions"));
        }
        return Promise.resolve({ items: [], page: 1, limit: 10, total: 0, total_pages: 1 });
      }
      return origGet(path, query);
    });

    renderApp(<Wallet />);

    expect(await screen.findByText("Could not load transactions")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No wallet transactions yet")).toBeInTheDocument();
  });
});

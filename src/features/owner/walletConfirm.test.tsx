/** Live-mode Wallet topup phase test (USE_MOCKS = false) with Razorpay checkout stubbed. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { Toaster, toast } from "sonner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "@/api/client";
import { openCheckout } from "@/lib/razorpay";
import Wallet from "./Wallet";

vi.mock("@/api/client", () => ({ USE_MOCKS: false, api: { get: vi.fn(), post: vi.fn() } }));
vi.mock("@/lib/razorpay", () => ({ openCheckout: vi.fn() }));

let balancePaise = 10_000;

beforeEach(() => {
  balancePaise = 10_000;
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === "/wallet") {
      return {
        balance_paise: balancePaise,
        low_balance: balancePaise < 10_000,
        pricing: { id: 1, utility_paise: 20, marketing_paise: 110, authentication_paise: 18, updated_at: "2026-12-29T00:00:00Z" },
      } as never;
    }
    if (path === "/wallet/transactions") {
      return { items: [], page: 1, limit: 10, total: 0, total_pages: 1 } as never;
    }
    throw new Error(path);
  });
  vi.mocked(api.post).mockResolvedValue({
    order_id: "ord-1",
    razorpay_order_id: "order_rzp_1",
    amount_paise: 50_000,
    currency: "INR",
    key_id: "rzp_test_live",
  } as never);
});

afterEach(() => {
  toast.dismiss();
  vi.resetAllMocks();
});

it("shows 'Opening Razorpay...' during checkout and switches to 'Confirming payment...' once payment completes", async () => {
  let resolveCheckout!: () => void;
  let resolveConfirmGet!: (v: unknown) => void;

  vi.mocked(openCheckout).mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        resolveCheckout = resolve;
      }),
  );

  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Wallet />
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>,
  );

  await screen.findByText("₹100.00");

  // Trigger top up -> enters "Opening Razorpay..." phase
  fireEvent.click(screen.getByRole("button", { name: "Top up" }));
  expect(await screen.findByRole("button", { name: "Opening Razorpay..." })).toBeDisabled();

  // Hold the subsequent confirmation /wallet poll so we can assert "Confirming payment..."
  vi.mocked(api.get).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveConfirmGet = resolve;
      }),
  );

  // Payment finishes in Razorpay popup -> must switch to "Confirming payment..."
  resolveCheckout();
  expect(await screen.findByRole("button", { name: "Confirming payment..." })).toBeDisabled();

  // Webhook has now credited balance -> resolves confirm poll
  balancePaise = 60_000;
  resolveConfirmGet({
    balance_paise: 60_000,
    low_balance: false,
    pricing: { id: 1, utility_paise: 20, marketing_paise: 110, authentication_paise: 18, updated_at: "2026-12-29T00:00:00Z" },
  });

  await waitFor(() => expect(screen.getByRole("button", { name: "Top up" })).toBeEnabled());
  expect(await screen.findByText(/₹500\.00 added via Razorpay/i)).toBeInTheDocument();
});

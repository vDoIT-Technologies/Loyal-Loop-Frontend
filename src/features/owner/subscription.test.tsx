/** The Subscription page against the real-API code path (USE_MOCKS = false) with Razorpay stubbed. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast, Toaster } from "sonner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "@/api/client";
import { openCheckout } from "@/lib/razorpay";
import Subscription from "./Subscription";

vi.mock("@/api/client", () => ({ USE_MOCKS: false, api: { get: vi.fn(), post: vi.fn() } }));
vi.mock("@/lib/razorpay", () => ({ openCheckout: vi.fn() }));

const plan = (code: string, name: string, price_paise: number) => ({ code, name, price_paise, per: "shop", max_outlets: 1, features: [], active: true });
const PLANS = [plan("basic", "Basic", 29900), plan("growth", "Growth", 59900)];
const invoice = { id: "inv-1", shop_id: "s", invoice_no: "LL/2026/0002", amount_paise: 59900, gst_paise: 10782, total_paise: 70682, period_start: "2026-12-26", period_end: "2027-01-25", razorpay_payment_id: "pay_1", pdf_url: null, created_at: "2026-12-26T00:00:00Z" };

let view: Record<string, any>;
beforeEach(() => {
  view = {
    subscription: { shop_id: "s", plan: "basic", razorpay_subscription_id: null, status: "trialing", current_period_end: "2027-01-04T00:00:00Z", cancelled_at: null },
    plan: PLANS[0], shop_status: "trial", trial_ends_at: "2027-01-04T00:00:00Z", invoices: [], outlets: 1,
  };
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === "/plans") return PLANS as never;
    if (path === "/subscription") return structuredClone(view) as never;
    if (path.endsWith("/pdf")) return { url: "#signed-pdf" } as never;
    throw new Error(path);
  });
  vi.mocked(api.post).mockResolvedValue({ subscription_id: "sub_1", key_id: "rzp_test_x" } as never);
});
afterEach(() => { toast.dismiss(); vi.useRealTimers(); vi.resetAllMocks(); });

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><Subscription /><Toaster /></QueryClientProvider>);
}

it("opens Razorpay and shows success only once the plan is active", async () => {
  vi.mocked(openCheckout).mockImplementation(async () => {
    Object.assign(view.subscription, { plan: "growth", status: "active", razorpay_subscription_id: "sub_1" });
    view.invoices = [invoice];
  });
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: "Switch to Growth" }));

  expect(await screen.findByText(/You're on Growth now/)).toBeInTheDocument();
  expect(openCheckout).toHaveBeenCalledWith(expect.objectContaining({ key: "rzp_test_x", subscription_id: "sub_1" }));
  expect(await screen.findByRole("button", { name: "Current plan" })).toBeDisabled();
});

it("closing the payment window doesn't claim the plan changed", async () => {
  vi.mocked(openCheckout).mockRejectedValue(new Error("Payment cancelled"));
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: "Switch to Growth" }));

  expect(await screen.findByText("Payment cancelled")).toBeInTheDocument();
  expect(screen.queryByText(/You're on Growth now/)).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("button", { name: "Switch to Growth" })).toBeEnabled());
});

it("says the payment was received when the webhook is slow", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.mocked(openCheckout).mockResolvedValue(undefined);
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: "Switch to Growth" }));
  await waitFor(() => expect(openCheckout).toHaveBeenCalled());
  await vi.advanceTimersByTimeAsync(31_000);

  expect(await screen.findByText(/Payment received\. Growth will be active/)).toBeInTheDocument();
});

it("lets a trial shop pay for the plan it is on, and shows the trial end date", async () => {
  renderPage();
  expect(await screen.findByRole("button", { name: "Subscribe to Basic" })).toBeEnabled();
  expect(screen.getByText(/Free trial until/)).not.toHaveTextContent("Invalid Date");
});

it("downloads an invoice through its signed link", async () => {
  view.invoices = [invoice];
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: /PDF/ }));
  await waitFor(() => expect(window.location.hash).toBe("#signed-pdf"));
});

it("tells a shop whose trial has ended to choose a plan", async () => {
  view.shop_status = "past_due";
  renderPage();
  expect(await screen.findByText(/Your free trial ended on .* Choose a plan to continue\./)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Subscribe to Basic" })).toBeEnabled();
});

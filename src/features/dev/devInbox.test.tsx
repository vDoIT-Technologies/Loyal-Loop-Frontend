import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { Toaster, toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, setAccessToken } from "@/api/client";
import { ApiError } from "@/api/types";
import { SEED } from "@/mocks/db/seed";
import { getDb } from "@/mocks/db/store";
import { DevDock } from "./DevDock";
import DevInbox from "./DevInbox";

function renderView(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        {ui}
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>,
  );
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

describe("Dev Inbox & Tools (BE-054)", () => {
  it("renders WhatsApp + email messages in the inbox and hides/guards when disabled in production (404)", async () => {
    const db = getDb().tables;
    db.message_logs.push({
      id: "msg-email-1",
      shop_id: null,
      customer_id: null,
      campaign_id: null,
      template: "weekly_summary",
      channel: "email",
      to: "owner@demo.in",
      body: "Weekly summary for Brew & Bake",
      status: "delivered",
      provider_message_id: "mail-1",
      cost_paise: 0,
      error: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    renderView(<DevInbox />);
    expect(await screen.findByText(/LoyalLoop → owner@demo\.in/)).toBeInTheDocument();
    expect(screen.getByText(/weekly_summary \(email\)/)).toBeInTheDocument();

    // Production 404 hides DevDock and shows disabled notice on DevInbox
    vi.spyOn(api, "get").mockRejectedValue(new ApiError(404, "no_route", "Not found"));
    renderView(<DevDock />);
    await waitFor(() => expect(screen.queryByRole("button", { name: /Dev inbox/i })).not.toBeInTheDocument());

    renderView(<DevInbox />);
    expect(await screen.findByText("Developer tools are unavailable in production.")).toBeInTheDocument();
  });

  it("validates inbound simulation fields and calls POST /dev/inbound for STOP vs ignored messages", async () => {
    const postSpy = vi.spyOn(api, "post");
    renderView(<DevInbox />);

    const phoneInput = (await screen.findByLabelText("Customer phone")) as HTMLInputElement;
    const textInput = screen.getByLabelText("Reply text") as HTMLInputElement;
    const shopInput = screen.getByLabelText("Shop ID (optional)") as HTMLInputElement;
    const submitBtn = screen.getByRole("button", { name: "Send inbound" });

    // Invalid phone, blank text, bad shop UUID
    fireEvent.change(phoneInput, { target: { value: "123" } });
    fireEvent.blur(phoneInput);
    expect(await screen.findByText("Enter a valid mobile number")).toBeInTheDocument();
    expect(phoneInput).toHaveAttribute("aria-invalid", "true");

    fireEvent.change(textInput, { target: { value: "   " } });
    fireEvent.blur(textInput);
    expect(await screen.findByText("Enter a message reply (e.g. STOP)")).toBeInTheDocument();

    fireEvent.change(shopInput, { target: { value: "not-a-uuid" } });
    fireEvent.blur(shopInput);
    expect(await screen.findByText("Enter a valid shop ID (UUID)")).toBeInTheDocument();

    fireEvent.click(submitBtn);
    await waitFor(() => expect(postSpy).not.toHaveBeenCalledWith("/dev/inbound", expect.anything()));

    // Fix inputs -> sends normalized E.164 to /dev/inbound and opts customer out
    fireEvent.change(phoneInput, { target: { value: "98765 43210" } });
    fireEvent.change(textInput, { target: { value: "STOP" } });
    fireEvent.change(shopInput, { target: { value: SEED.shopBrew } });

    fireEvent.click(submitBtn);
    await waitFor(() =>
      expect(postSpy).toHaveBeenCalledWith("/dev/inbound", {
        from: "+919876543210",
        text: "STOP",
        shop_id: SEED.shopBrew,
      }),
    );
    expect(await screen.findByText(/Opted out of 1 shop\(s\)/)).toBeInTheDocument();

    // Non-STOP message returns ignored
    fireEvent.change(textInput, { target: { value: "Thanks!" } });
    fireEvent.click(submitBtn);
    expect(await screen.findByText(/Reply ignored/)).toBeInTheDocument();
  });

  it("runs expiry/birthday jobs and requires confirmation before POST /dev/reset", async () => {
    const postSpy = vi.spyOn(api, "post");
    renderView(<DevInbox />);

    fireEvent.click(await screen.findByRole("button", { name: /Run points expiry/i }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith("/dev/jobs/expire-points"));
    expect(await screen.findByText(/Expired \d+ entries/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Run birthday bonuses/i }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith("/dev/jobs/birthdays"));
    expect(await screen.findByText(/\d+ birthday bonuses/)).toBeInTheDocument();

    // Reset requires confirmation
    fireEvent.click(screen.getByRole("button", { name: /Reset demo data/i }));
    expect(await screen.findByText("Reset demo database?")).toBeInTheDocument();
    expect(postSpy).not.toHaveBeenCalledWith("/dev/reset");

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Reset demo database?")).not.toBeInTheDocument());
    expect(postSpy).not.toHaveBeenCalledWith("/dev/reset");

    fireEvent.click(screen.getByRole("button", { name: /Reset demo data/i }));
    fireEvent.click(await screen.findByRole("button", { name: "Reset database" }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith("/dev/reset"));
    expect(await screen.findByText("Demo data reset")).toBeInTheDocument();
  });
});

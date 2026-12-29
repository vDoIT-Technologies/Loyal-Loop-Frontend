import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, setAccessToken } from "@/api/client";
import {
  aiWriterInputSchema,
  ApiError,
  campaignSchema,
  estimateCampaignSchema,
  type Session,
} from "@/api/types";
import { AuthProvider } from "@/auth/AuthProvider";
import { isQuietHoursIst } from "@/lib/utils";
import Campaigns from "./Campaigns";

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

const toLocalInput = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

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

describe("Campaigns, Estimate & AI Zod validation", () => {
  it("validates whitespace, schedule dates, estimate segments, AI goal length, and IST quiet hours", () => {
    expect(
      campaignSchema.safeParse({
        name: "   ",
        segment_key: "all",
        template_id: "tpl-1",
        offer: "20% off",
        schedule: "now",
      }).success,
    ).toBe(false);

    expect(
      campaignSchema.safeParse({
        name: "Weekend Offer",
        segment_key: "all",
        template_id: "tpl-1",
        offer: "   ",
        schedule: "now",
      }).success,
    ).toBe(false);

    // Later schedule validation edge cases
    expect(
      campaignSchema.safeParse({
        name: "Scheduled",
        segment_key: "all",
        template_id: "tpl-1",
        offer: "Free dessert",
        schedule: "later",
        scheduled_at: "",
      }).success,
    ).toBe(false);

    expect(
      campaignSchema.safeParse({
        name: "Scheduled",
        segment_key: "all",
        template_id: "tpl-1",
        offer: "Free dessert",
        schedule: "later",
        scheduled_at: new Date(Date.now() - 60_000).toISOString(),
      }).success,
    ).toBe(false);

    expect(
      campaignSchema.safeParse({
        name: "Scheduled",
        segment_key: "all",
        template_id: "tpl-1",
        offer: "Free dessert",
        schedule: "later",
        scheduled_at: new Date(Date.now() + 31 * 86_400_000).toISOString(),
      }).success,
    ).toBe(false);

    expect(
      campaignSchema.safeParse({
        name: "Scheduled",
        segment_key: "all",
        template_id: "tpl-1",
        offer: "Free dessert",
        schedule: "later",
        scheduled_at: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      }).success,
    ).toBe(true);

    expect(estimateCampaignSchema.safeParse({ segment_key: "top_customers" }).success).toBe(true);
    expect(estimateCampaignSchema.safeParse({ segment_key: "invalid" }).success).toBe(false);

    expect(aiWriterInputSchema.safeParse({ segment_key: "all", goal: "a".repeat(301) }).success).toBe(false);
    expect(aiWriterInputSchema.safeParse({ segment_key: "all", goal: "20% off coffee" }).success).toBe(true);

    // 22:00 IST == 16:30 UTC (quiet hours), 14:00 IST == 08:30 UTC (active hours)
    expect(isQuietHoursIst(new Date("2026-12-28T16:30:00.000Z"))).toBe(true);
    expect(isQuietHoursIst(new Date("2026-12-28T08:30:00.000Z"))).toBe(false);
  });
});

describe("Campaigns, Segments, Estimate, Create & Retry (BE-041/042/043)", () => {
  it("disables New campaign on Basic plan with upgrade prompt", async () => {
    await loginAs("glow@demo.in");
    renderPage(<Campaigns />);

    expect(await screen.findByText(/Campaigns are on/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /New campaign/i })).toBeDisabled();
  });

  it("loads segments & estimate, validates form + schedule edge cases, and handles BE-043 sending status", async () => {
    await loginAs("owner@demo.in");
    const origPost = api.post.bind(api);
    const postSpy = vi.spyOn(api, "post");

    renderPage(<Campaigns />);
    const newBtn = await screen.findByRole("button", { name: /New campaign/i });
    await waitFor(() => expect(newBtn).not.toBeDisabled());
    fireEvent.click(newBtn);

    expect(await screen.findByText("New WhatsApp campaign")).toBeInTheDocument();
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith("/campaigns/estimate", { segment_key: "not_visited_30d" }));

    // Switching segments updates estimate + auto campaign name
    fireEvent.click(screen.getByRole("button", { name: /Everyone/i }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith("/campaigns/estimate", { segment_key: "all" }));
    expect((screen.getByLabelText("Campaign name") as HTMLInputElement).value).toBe("Everyone");

    // Empty/whitespace offer fails validation without submitting
    fireEvent.change(screen.getByLabelText("3. Offer text"), { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "Send campaign" }));
    expect(await screen.findByText("Describe the offer (at least 2 characters)")).toBeInTheDocument();
    expect(postSpy).not.toHaveBeenCalledWith("/campaigns", expect.anything());

    // Schedule = later with empty date shows inline validation error
    fireEvent.change(screen.getByLabelText("When"), { target: { value: "later" } });
    fireEvent.change(screen.getByLabelText("3. Offer text"), { target: { value: "Buy 1 get 1 free" } });
    fireEvent.click(screen.getByRole("button", { name: "Schedule campaign" }));
    expect(await screen.findByText("Pick a date and time to schedule")).toBeInTheDocument();

    // Past date rejected
    fireEvent.change(screen.getByLabelText("Send at"), {
      target: { value: toLocalInput(new Date(Date.now() - 3600_000)) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Schedule campaign" }));
    expect(await screen.findByText("Scheduled time must be in the future")).toBeInTheDocument();

    // Valid Send now submitting and backend returning BE-043 async status = "sending"
    postSpy.mockImplementation(async (path, body, opts) => {
      if (path === "/campaigns") {
        const created = (await origPost(path, body, opts)) as { id: string; name: string; status: string };
        return { ...created, status: "sending", recipient_count: 0, actual_cost_paise: 0 };
      }
      return origPost(path, body, opts);
    });

    fireEvent.change(screen.getByLabelText("When"), { target: { value: "now" } });
    fireEvent.click(screen.getByRole("button", { name: "Send campaign" }));

    await waitFor(() =>
      expect(postSpy).toHaveBeenCalledWith(
        "/campaigns",
        expect.objectContaining({
          name: "Everyone",
          segment_key: "all",
          offer: "Buy 1 get 1 free",
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByText("New WhatsApp campaign")).not.toBeInTheDocument());
  });

  it("retries blocked campaigns via POST /campaigns/:id/retry", async () => {
    await loginAs("owner@demo.in");
    const origGet = api.get.bind(api);
    const origPost = api.post.bind(api);
    vi.spyOn(api, "get").mockImplementation((path, query) => {
      if (path === "/campaigns") {
        return Promise.resolve({
          items: [
            {
              id: "cmp-blocked-1",
              shop_id: "shop-1",
              name: "Blocked Blast",
              segment_key: "all",
              template_id: "tpl-1",
              variables: { offer: "25% off" },
              scheduled_at: null,
              status: "blocked",
              block_reason: "Wallet needs ₹100.00",
              recipient_count: 10,
              estimated_cost_paise: 1100,
              actual_cost_paise: 0,
              delivered: 0,
              read: 0,
              came_back: 0,
              revenue_paise: 0,
              created_by: "user-1",
              sent_at: null,
              created_at: new Date().toISOString(),
            },
          ],
          page: 1,
          limit: 10,
          total: 1,
          total_pages: 1,
        });
      }
      return origGet(path, query);
    });
    const postSpy = vi.spyOn(api, "post").mockImplementation((path, body, opts) => {
      if (path === "/campaigns/cmp-blocked-1/retry") {
        return Promise.resolve({ id: "cmp-blocked-1", status: "sending" });
      }
      return origPost(path, body, opts);
    });

    renderPage(<Campaigns />);
    const retryBtn = await screen.findByRole("button", { name: "Retry" });
    fireEvent.click(retryBtn);

    await waitFor(() => expect(postSpy).toHaveBeenCalledWith("/campaigns/cmp-blocked-1/retry"));
  });

  it("warns and disables submit when estimate shows 0 reachable recipients", async () => {
    await loginAs("owner@demo.in");
    const origPost = api.post.bind(api);
    vi.spyOn(api, "post").mockImplementation((path, body, opts) => {
      if (path === "/campaigns/estimate") {
        return Promise.resolve({
          count: 12,
          reachable: 0,
          excluded: 12,
          estimated_cost_paise: 0,
          wallet_balance_paise: 50000,
          quiet_hours: false,
        });
      }
      return origPost(path, body, opts);
    });

    renderPage(<Campaigns />);
    const newBtn = await screen.findByRole("button", { name: /New campaign/i });
    await waitFor(() => expect(newBtn).not.toBeDisabled());
    fireEvent.click(newBtn);

    expect(await screen.findByText(/No reachable customers in this segment right now/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send campaign" })).toBeDisabled();
  });
});

describe("AI Campaign Writer integration (BE-045)", () => {
  it("fetches suggestions, clamps long goals <= 300 chars, fills offer, and shows friendly 503 fallback", async () => {
    await loginAs("owner@demo.in");
    const origPost = api.post.bind(api);
    const postSpy = vi.spyOn(api, "post");

    renderPage(<Campaigns />);
    const newBtn = await screen.findByRole("button", { name: /New campaign/i });
    await waitFor(() => expect(newBtn).not.toBeDisabled());
    fireEvent.click(newBtn);

    const offerBox = (await screen.findByLabelText("3. Offer text")) as HTMLTextAreaElement;
    const longDraft = "x".repeat(350);
    fireEvent.change(offerBox, { target: { value: longDraft } });

    fireEvent.click(screen.getByRole("button", { name: /Write with AI/i }));
    await waitFor(() =>
      expect(postSpy).toHaveBeenCalledWith("/ai/campaign-writer", {
        segment_key: "not_visited_30d",
        goal: "x".repeat(300),
      }),
    );

    const suggestionBtn = await screen.findByRole("button", { name: /It's been a while/i });
    fireEvent.click(suggestionBtn);
    expect(offerBox.value).toMatch(/It's been a while/i);

    // Friendly 503 unavailability preserves offer text and shows inline fallback
    postSpy.mockImplementation((path, body, opts) => {
      if (path === "/ai/campaign-writer") {
        return Promise.reject(
          new ApiError(503, "ai_unavailable", "AI writer is temporarily unavailable. You can still write your offer manually."),
        );
      }
      return origPost(path, body, opts);
    });

    fireEvent.click(screen.getByRole("button", { name: /Write with AI/i }));
    expect(
      await screen.findByText("AI writer is temporarily unavailable. You can still write your offer manually."),
    ).toBeInTheDocument();
    expect(offerBox.value).toMatch(/It's been a while/i);
  });
});

describe("Campaigns dialog defaults, background refresh, and estimate freshness", () => {
  it("picks default marketing template by segment and preserves manual owner choice", async () => {
    await loginAs("owner@demo.in");
    const origGet = api.get.bind(api);
    vi.spyOn(api, "get").mockImplementation((path, query) => {
      if (path === "/templates") {
        return Promise.resolve([
          {
            id: "tpl-bday",
            name: "birthday_treat",
            category: "marketing",
            body: "Happy birthday {{name}}! {{offer}}",
            variables: ["name", "offer"],
            status: "approved",
          },
          {
            id: "tpl-miss",
            name: "we_miss_you",
            category: "marketing",
            body: "We miss you {{name}} at {{shop}}! {{offer}}",
            variables: ["name", "offer"],
            status: "approved",
          },
          {
            id: "tpl-gen",
            name: "general_offer",
            category: "marketing",
            body: "Hi {{name}}, {{shop}} has an offer: {{offer}}",
            variables: ["name", "offer"],
            status: "approved",
          },
        ]);
      }
      return origGet(path, query);
    });

    renderPage(<Campaigns />);
    const newBtn = await screen.findByRole("button", { name: /New campaign/i });
    await waitFor(() => expect(newBtn).not.toBeDisabled());
    fireEvent.click(newBtn);

    const select = (await screen.findByLabelText("2. WhatsApp template (Meta-approved)")) as HTMLSelectElement;
    // Default segment is not_visited_30d -> must pick we_miss_you even though birthday_treat is first in the list
    await waitFor(() => expect(select.value).toBe("tpl-miss"));

    fireEvent.click(screen.getByRole("button", { name: /Birthday this week/i }));
    await waitFor(() => expect(select.value).toBe("tpl-bday"));

    fireEvent.click(screen.getByRole("button", { name: /Everyone/i }));
    await waitFor(() => expect(select.value).toBe("tpl-gen"));

    fireEvent.click(screen.getByRole("button", { name: /Not visited 30\+ days|Not visited in 30/i }));
    await waitFor(() => expect(select.value).toBe("tpl-miss"));

    // Owner picks a template manually -> subsequent segment changes keep it
    fireEvent.change(select, { target: { value: "tpl-gen" } });
    expect(select.value).toBe("tpl-gen");

    fireEvent.click(screen.getByRole("button", { name: /Birthday this week/i }));
    await waitFor(() => expect(select.value).toBe("tpl-gen"));
  });

  it("refreshes shop, wallet, and dashboard when a campaign transitions from sending to sent", async () => {
    await loginAs("owner@demo.in");
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
    });
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
    const origGet = api.get.bind(api);
    let pollCount = 0;

    vi.spyOn(api, "get").mockImplementation((path, query) => {
      if (path === "/campaigns") {
        pollCount += 1;
        const status = pollCount === 1 ? "sending" : "sent";
        return Promise.resolve({
          items: [
            {
              id: "cmp-live-1",
              shop_id: "shop-1",
              name: "Winback",
              segment_key: "not_visited_30d",
              template_id: "tpl-1",
              variables: { offer: "20% off" },
              scheduled_at: null,
              status,
              block_reason: null,
              recipient_count: status === "sent" ? 7 : 0,
              estimated_cost_paise: 770,
              actual_cost_paise: status === "sent" ? 770 : 0,
              delivered: status === "sent" ? 7 : 0,
              read: 0,
              came_back: 0,
              revenue_paise: 0,
              created_by: "user-1",
              sent_at: status === "sent" ? new Date().toISOString() : null,
              created_at: new Date().toISOString(),
            },
          ],
          page: 1,
          limit: 10,
          total: 1,
          total_pages: 1,
        });
      }
      return origGet(path, query);
    });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <AuthProvider>
            <Campaigns />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("sending")).toBeInTheDocument();
    expect(invalidateSpy).not.toHaveBeenCalledWith({ queryKey: ["shop"] });
    expect(invalidateSpy).not.toHaveBeenCalledWith({ queryKey: ["wallet"] });
    expect(invalidateSpy).not.toHaveBeenCalledWith({ queryKey: ["dashboard"] });

    // Trigger next poll -> campaign becomes "sent"
    await qc.refetchQueries({ queryKey: ["campaigns", 1] });
    expect(await screen.findByText("sent")).toBeInTheDocument();

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["shop"] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["wallet"] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["dashboard"] });
    });
  });

  it("refetches the campaign estimate every time New campaign opens", async () => {
    await loginAs("owner@demo.in");
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
    });
    const origPost = api.post.bind(api);
    let estimateCalls = 0;

    vi.spyOn(api, "post").mockImplementation((path, body, opts) => {
      if (path === "/campaigns/estimate") {
        estimateCalls += 1;
        return Promise.resolve({
          count: 10,
          reachable: 7,
          excluded: 3,
          estimated_cost_paise: 770,
          wallet_balance_paise: estimateCalls === 1 ? 99340 : 98570,
          quiet_hours: false,
        });
      }
      return origPost(path, body, opts);
    });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <AuthProvider>
            <Campaigns />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const newBtn = await screen.findByRole("button", { name: /New campaign/i });
    await waitFor(() => expect(newBtn).not.toBeDisabled());
    fireEvent.click(newBtn);

    expect(await screen.findByText("₹993.40")).toBeInTheDocument();
    expect(estimateCalls).toBe(1);

    // Close dialog then reopen immediately -> must refetch fresh wallet balance despite global staleTime
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByText("New WhatsApp campaign")).not.toBeInTheDocument());

    fireEvent.click(newBtn);
    expect(await screen.findByText("₹985.70")).toBeInTheDocument();
    expect(estimateCalls).toBe(2);
  });
});

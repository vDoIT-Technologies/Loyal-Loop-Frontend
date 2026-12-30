import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, setAccessToken } from "@/api/client";
import { ApiError, templateStatusSchema, updateTemplateStatusSchema, type Session } from "@/api/types";
import { AuthProvider } from "@/auth/AuthProvider";
import AdminTemplates from "@/features/admin/AdminTemplates";
import Activity from "./Activity";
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

describe("template schemas", () => {
  it("validates approved, pending, and rejected template statuses", () => {
    expect(templateStatusSchema.safeParse("approved").success).toBe(true);
    expect(templateStatusSchema.safeParse("pending").success).toBe(true);
    expect(templateStatusSchema.safeParse("rejected").success).toBe(true);
    expect(templateStatusSchema.safeParse("draft").success).toBe(false);
    expect(updateTemplateStatusSchema.safeParse({ status: "" }).success).toBe(false);
  });
});

describe("Activity Audit & Message log error recovery", () => {
  it("shows error with Retry on Audit tab and switches cleanly to live Message log", async () => {
    await loginAs("owner@demo.in");
    const origGet = api.get.bind(api);
    let fail = true;
    vi.spyOn(api, "get").mockImplementation((path, query) => {
      if (fail && path === "/audit-logs") {
        return Promise.reject(new ApiError(500, "internal", "Unable to load audit logs"));
      }
      return origGet(path, query);
    });

    renderPage(<Activity />);

    expect(await screen.findByText("Unable to load audit logs")).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No activity logged yet")).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByRole("tab", { name: "Message log" }));
    fireEvent.click(screen.getByRole("tab", { name: "Message log" }));
    await waitFor(() => expect(screen.getAllByText(/whatsapp/i).length).toBeGreaterThan(0));
  });

  it("shows empty state when a shop has no messages", async () => {
    await loginAs("glow@demo.in");
    const origGet = api.get.bind(api);
    vi.spyOn(api, "get").mockImplementation((path, query) => {
      if (path === "/messages") {
        return Promise.resolve({ items: [], page: 1, limit: 10, total: 0, total_pages: 1 });
      }
      return origGet(path, query);
    });

    renderPage(<Activity />);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Message log" }));
    fireEvent.click(screen.getByRole("tab", { name: "Message log" }));

    expect(await screen.findByText("No messages sent yet")).toBeInTheDocument();
  });
});

describe("AdminTemplates integration", () => {
  it("filters by status and persists status updates via PATCH /admin/templates/:id", async () => {
    await loginAs("admin@loyalloop.in", "admin1234");
    const patchSpy = vi.spyOn(api, "patch");

    renderPage(<AdminTemplates />);

    const pendingBtn = await screen.findByRole("button", { name: /pending \(1\)/i });
    fireEvent.click(pendingBtn);

    expect(screen.getByText("festive_offer")).toBeInTheDocument();
    expect(screen.queryByText("we_miss_you")).not.toBeInTheDocument();

    const select = screen.getByLabelText("Status for festive_offer") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "approved" } });

    await waitFor(() =>
      expect(patchSpy).toHaveBeenCalledWith(expect.stringMatching(/^\/admin\/templates\//), { status: "approved" }),
    );
    await waitFor(() => expect(screen.getByRole("button", { name: /pending \(0\)/i })).toBeInTheDocument());
  });
});

describe("AdminTemplates Twilio Content SID", () => {
  it("refuses a wrong id, saves a correct one and can clear it", async () => {
    await loginAs("admin@loyalloop.in", "admin1234");
    const patchSpy = vi.spyOn(api, "patch");
    renderPage(<AdminTemplates />);

    const field = () => screen.getByLabelText("Twilio Content SID for points_earned") as HTMLInputElement;
    const submit = () => fireEvent.submit(field().closest("form")!);
    await screen.findByLabelText("Twilio Content SID for points_earned");

    fireEvent.change(field(), { target: { value: "SM123" } });
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(/HX/);
    expect(patchSpy).not.toHaveBeenCalled();

    const sid = `HX${"a1".repeat(16)}`;
    fireEvent.change(field(), { target: { value: ` ${sid} ` } });
    submit();
    await waitFor(() => expect(patchSpy).toHaveBeenLastCalledWith(expect.any(String), { twilio_content_sid: sid }));
    await waitFor(() => expect(field().value).toBe(sid));

    fireEvent.change(field(), { target: { value: "" } });
    submit();
    await waitFor(() => expect(patchSpy).toHaveBeenLastCalledWith(expect.any(String), { twilio_content_sid: null }));
  });
});

describe("Campaigns Owner Templates & Error handling", () => {
  it("shows Retry on GET /campaigns failure and renders only marketing templates", async () => {
    await loginAs("owner@demo.in");
    const origGet = api.get.bind(api);
    let fail = true;
    vi.spyOn(api, "get").mockImplementation((path, query) => {
      if (fail && path === "/campaigns") {
        return Promise.reject(new ApiError(500, "internal", "Could not load campaigns"));
      }
      return origGet(path, query);
    });

    renderPage(<Campaigns />);

    expect(await screen.findByText("Could not load campaigns")).toBeInTheDocument();
    expect(await screen.findByText("we_miss_you")).toBeInTheDocument();
    expect(screen.queryByText("points_earned")).not.toBeInTheDocument();
    expect(screen.queryByText("login_otp")).not.toBeInTheDocument();

    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Win-back: 20% off")).toBeInTheDocument();
  });

  it("opens New campaign and auto-selects a real marketing template UUID when campaigns API is available", async () => {
    await loginAs("owner@demo.in");

    renderPage(<Campaigns />);

    const newBtn = await screen.findByRole("button", { name: /New campaign/i });
    await waitFor(() => expect(newBtn).not.toBeDisabled());
    fireEvent.click(newBtn);

    await waitFor(() => {
      const opts = screen.getAllByRole("option") as HTMLOptionElement[];
      expect(opts.some((o) => o.selected && o.value !== "" && o.value !== "tpl_winback")).toBe(true);
    });
  });
});

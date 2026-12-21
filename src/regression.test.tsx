import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, setAccessToken } from "@/api/client";
import { adjustPointsSchema, enrolMemberSchema, type Session } from "@/api/types";
import { AuthProvider, useAuth } from "@/auth/AuthProvider";
import Customers from "@/features/owner/Customers";
import { istToday } from "@/lib/utils";

function renderWithProviders(el: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <AuthProvider>{el}</AuthProvider>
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
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("IST date helper and schemas", () => {
  it("computes today in Asia/Kolkata (+05:30) rather than UTC", () => {
    vi.useFakeTimers();
    // 20:00 UTC on Dec 21 is 01:30 IST on Dec 22
    vi.setSystemTime(new Date("2026-12-21T20:00:00.000Z"));
    expect(istToday()).toBe("2026-12-22");
    expect(enrolMemberSchema.safeParse({ phone: "9876543210", name: "Riya", birthday: "2026-12-22" }).success).toBe(true);
    expect(enrolMemberSchema.safeParse({ phone: "9876543210", name: "Riya", birthday: "2026-12-23" }).success).toBe(false);

    // 18:29:59 UTC on Dec 21 is 23:59:59 IST on Dec 21
    vi.setSystemTime(new Date("2026-12-21T18:29:59.000Z"));
    expect(istToday()).toBe("2026-12-21");
  });

  it("rejects empty, undefined, and zero values in adjustPointsSchema", () => {
    expect(adjustPointsSchema.safeParse({ points: "", reason: "Fix bill" }).success).toBe(false);
    expect(adjustPointsSchema.safeParse({ points: undefined, reason: "Fix bill" }).success).toBe(false);
    expect(adjustPointsSchema.safeParse({ points: "0", reason: "Fix bill" }).success).toBe(false);

    const ok = adjustPointsSchema.safeParse({ points: "-20", reason: "Fix bill" });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.points).toBe(-20);
  });
});

describe("AuthProvider boot behavior", () => {
  it("does not re-fetch /auth/me right after signIn", async () => {
    const getSpy = vi.spyOn(api, "get");
    const session = await api.post<Session>("/auth/login", { email: "owner@demo.in", password: "demo1234" });

    function SignInProbe() {
      const { user, signIn } = useAuth();
      return (
        <div>
          <span data-testid="user-email">{user?.email ?? "anon"}</span>
          <button type="button" onClick={() => signIn(session)}>
            Do SignIn
          </button>
        </div>
      );
    }

    renderWithProviders(<SignInProbe />);
    expect(screen.getByTestId("user-email")).toHaveTextContent("anon");

    fireEvent.click(screen.getByRole("button", { name: "Do SignIn" }));
    await waitFor(() => expect(screen.getByTestId("user-email")).toHaveTextContent("owner@demo.in"));
    expect(getSpy).not.toHaveBeenCalledWith("/auth/me");
  });
});

describe("Customers MemberDialog adjust points input", () => {
  it("starts empty with -20 placeholder and rejects empty submit instead of sending 0", async () => {
    const session = await api.post<Session>("/auth/login", { email: "owner@demo.in", password: "demo1234" });
    setAccessToken(session.access_token);
    sessionStorage.setItem("ll.user", JSON.stringify(session.user));
    const postSpy = vi.spyOn(api, "post");

    renderWithProviders(<Customers />);

    const aarav = await screen.findByText(/Aarav/i);
    fireEvent.click(aarav);

    const ptsInput = await screen.findByPlaceholderText("-20");
    expect((ptsInput as HTMLInputElement).value).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(screen.getByText(/Points are required|expected number/i)).toBeInTheDocument());
    expect(postSpy).not.toHaveBeenCalledWith("/points/adjust", expect.anything());
  });
});

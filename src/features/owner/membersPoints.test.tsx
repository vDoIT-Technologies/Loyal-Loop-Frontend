import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, setAccessToken } from "@/api/client";
import { adjustPointsSchema, ApiError, earnSchema, enrolMemberSchema, type Session } from "@/api/types";
import { AuthProvider } from "@/auth/AuthProvider";
import OwnerLayout from "@/components/layout/OwnerLayout";
import { isForbiddenError, isNotImplementedError, isSuspendedError } from "@/lib/errors";
import StaffScreen from "@/features/staff/StaffScreen";
import Customers from "./Customers";

function renderApp(el: React.ReactNode, initialEntry = "/") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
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
      matches: true,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
  setAccessToken(null);
  sessionStorage.clear();
  await api.post("/dev/reset");
  vi.restoreAllMocks();
});

describe("tenancy & error guards + members/points schemas", () => {
  it("classifies 423 suspended, 501 not_implemented, and 403 forbidden/no_shop", () => {
    expect(isSuspendedError(new ApiError(423, "suspended", "Paused"))).toBe(true);
    expect(isNotImplementedError(new ApiError(501, "not_implemented", "Pending"))).toBe(true);
    expect(isForbiddenError(new ApiError(403, "no_shop", "No shop"))).toBe(true);
    expect(isSuspendedError(new ApiError(400, "bad_request", "Bad"))).toBe(false);
  });

  it("validates enrolMemberSchema, adjustPointsSchema, and earnSchema", () => {
    expect(enrolMemberSchema.safeParse({ phone: "123", name: "Test" }).success).toBe(false);
    expect(enrolMemberSchema.safeParse({ phone: "9876543210", name: "   " }).success).toBe(false);
    expect(enrolMemberSchema.safeParse({ phone: "9876543210", name: "Asha", birthday: "2099-01-01" }).success).toBe(false);
    expect(enrolMemberSchema.safeParse({ phone: "9876543210", name: "Asha", birthday: "1995-05-10" }).success).toBe(true);

    expect(adjustPointsSchema.safeParse({ points: 0, reason: "Test" }).success).toBe(false);
    expect(adjustPointsSchema.safeParse({ points: 10.5, reason: "Test" }).success).toBe(false);
    expect(adjustPointsSchema.safeParse({ points: -10, reason: "  " }).success).toBe(false);
    expect(adjustPointsSchema.safeParse({ points: 25, reason: "Correction" }).success).toBe(true);

    expect(earnSchema.safeParse({ phone: "9876543210", amount: "100", bill_no: "x".repeat(41) }).success).toBe(false);
    expect(earnSchema.safeParse({ phone: "9876543210", amount: "250.50", bill_no: "B-101" }).success).toBe(true);
  });
});

describe("Tenancy 423 suspended lock", () => {
  it("renders Shop suspended screen when /shop returns 423", async () => {
    await loginAs("owner@demo.in");
    const realGet = api.get.bind(api);
    vi.spyOn(api, "get").mockImplementation((path, q) => {
      if (path === "/shop") return Promise.reject(new ApiError(423, "suspended", "This shop is suspended. Contact support."));
      return realGet(path, q);
    });

    renderApp(
      <Routes>
        <Route path="/app" element={<OwnerLayout />}>
          <Route index element={<div>Dashboard Content</div>} />
        </Route>
      </Routes>,
      "/app",
    );

    await waitFor(() => expect(screen.getByText("Shop suspended")).toBeInTheDocument());
    expect(screen.queryByText("Dashboard Content")).not.toBeInTheDocument();
  });
});

describe("StaffScreen billing validations & 501 lookup handling", () => {
  it("blocks bills above max_bill_paise and shows 501 lookup notice instead of fake New customer", async () => {
    await loginAs("owner@demo.in");
    const realGet = api.get.bind(api);
    vi.spyOn(api, "get").mockImplementation((path, q) => {
      if (path === "/members/lookup") return Promise.reject(new ApiError(501, "not_implemented", "BE-025 not implemented"));
      return realGet(path, q);
    });

    renderApp(<StaffScreen />);

    const phoneInput = screen.getByPlaceholderText("Customer mobile");
    fireEvent.change(phoneInput, { target: { value: "9876543210" } });

    await waitFor(() => expect(screen.getAllByText(/Customer lookup is pending backend BE-025/i).length).toBeGreaterThan(0));
    expect(screen.queryByText(/isn't a member yet/i)).not.toBeInTheDocument();

    const amountInput = screen.getByPlaceholderText("Bill amount");
    fireEvent.change(amountInput, { target: { value: "25000" } });

    await waitFor(() => expect(screen.getByText(/Bills above ₹20,000 need owner approval/i)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /add/i })).toBeDisabled();
    expect(screen.getByLabelText("Outlet")).toBeInTheDocument();
  });
});

describe("Customers validation & 501 directory handling", () => {
  it("shows BE-025 pending notice instead of 'No customers match' and validates EnrolDialog", async () => {
    await loginAs("owner@demo.in");
    const realGet = api.get.bind(api);
    vi.spyOn(api, "get").mockImplementation((path, q) => {
      if (path === "/members") return Promise.reject(new ApiError(501, "not_implemented", "BE-025 not implemented"));
      return realGet(path, q);
    });

    renderApp(<Customers />);

    await waitFor(() => expect(screen.getByText("Customer directory coming soon")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /enrol customer/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Enrol$/i }));

    await waitFor(() => expect(screen.getByText("Enter a valid mobile number")).toBeInTheDocument());
    expect(screen.getByText("Name is required")).toBeInTheDocument();
  });
});

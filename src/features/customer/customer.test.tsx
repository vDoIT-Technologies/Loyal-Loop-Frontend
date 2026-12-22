import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, setAccessToken } from "@/api/client";
import {
  ApiError,
  customerOtpRequestSchema,
  customerOtpVerifySchema,
  joinSchema,
  type Session,
} from "@/api/types";
import { AuthProvider } from "@/auth/AuthProvider";
import CustomerLogin from "./CustomerLogin";
import Join from "./Join";
import MyPoints from "./MyPoints";

function renderRoute(el: React.ReactNode, initialEntry = "/", path = "/") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <AuthProvider>
          <Routes>
            <Route path={path} element={el} />
            <Route path="/me" element={<div data-testid="me-route">MyPoints Page</div>} />
          </Routes>
        </AuthProvider>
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

describe("customer join and OTP schemas", () => {
  it("validates IST birthday, phone, consent, and 6-digit OTP format", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-21T20:00:00.000Z")); // Dec 22 in IST

    expect(
      joinSchema.safeParse({
        phone: "9876543210",
        name: "Riya",
        birthday: "2026-12-22",
        referral_code: "AARA10",
        consent: true,
      }).success,
    ).toBe(true);

    expect(
      joinSchema.safeParse({
        phone: "9876543210",
        name: "Riya",
        birthday: "2026-12-23",
        consent: true,
      }).success,
    ).toBe(false);

    expect(
      joinSchema.safeParse({
        phone: "123",
        name: "Riya",
        consent: true,
      }).success,
    ).toBe(false);

    expect(customerOtpRequestSchema.safeParse({ phone: "9876543210" }).success).toBe(true);
    expect(customerOtpRequestSchema.safeParse({ phone: "999" }).success).toBe(false);
    expect(customerOtpVerifySchema.safeParse({ otp_id: "otp_1", code: "123456" }).success).toBe(true);
    expect(customerOtpVerifySchema.safeParse({ otp_id: "otp_1", code: "123" }).success).toBe(false);
  });
});

describe("Join screen end-to-end flow", () => {
  it("validates fields, normalizes referral_code, requests OTP, and completes join", async () => {
    const postSpy = vi.spyOn(api, "post");

    renderRoute(<Join />, "/c/brew-and-bake/join", "/c/:slug/join");

    expect(await screen.findByRole("heading", { name: "Brew & Bake Café" })).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("98765 43210"), { target: { value: "9811199900" } });
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Riya Sen" } });
    fireEvent.change(screen.getByLabelText("Referral code"), { target: { value: "aara10" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /Join & get points/i }));

    const otpInput = await screen.findByLabelText("6-digit verification code");
    expect(postSpy).toHaveBeenCalledWith("/public/shops/brew-and-bake/join/otp", { phone_e164: "+919811199900" });

    const otpRes = await postSpy.mock.results[0]?.value;
    fireEvent.change(otpInput, { target: { value: otpRes.dev_code } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm & join/i }));

    expect(await screen.findByRole("heading", { name: "You're in!" })).toBeInTheDocument();
    expect(postSpy).toHaveBeenCalledWith(
      "/public/shops/brew-and-bake/join",
      expect.objectContaining({
        phone_e164: "+919811199900",
        name: "Riya Sen",
        referral_code: "AARA10",
        consent: true,
        otp_id: otpRes.otp_id,
        code: otpRes.dev_code,
      }),
    );
  });
});

describe("CustomerLogin & MyPoints portal", () => {
  it("validates phone and logs customer in via 6-digit OTP", async () => {
    const postSpy = vi.spyOn(api, "post");

    renderRoute(<CustomerLogin />, "/me/login", "/me/login");

    const phoneInput = screen.getByLabelText("Mobile number");
    fireEvent.change(phoneInput, { target: { value: "123" } });
    fireEvent.click(screen.getByRole("button", { name: /Send code/i }));
    expect(await screen.findByText("Enter a valid mobile number")).toBeInTheDocument();
    expect(postSpy).not.toHaveBeenCalledWith("/customer-auth/otp/request", expect.anything());

    fireEvent.change(phoneInput, { target: { value: "9876543210" } });
    fireEvent.click(screen.getByRole("button", { name: /Send code/i }));

    const otpField = await screen.findByLabelText("6-digit code");
    const otpRes = await postSpy.mock.results.at(-1)?.value;
    fireEvent.change(otpField, { target: { value: otpRes.dev_code } });
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));

    expect(await screen.findByTestId("me-route")).toBeInTheDocument();
  });

  it("renders memberships and updates WhatsApp consent, or shows error retry on failure", async () => {
    const otp = await api.post<{ otp_id: string; dev_code: string }>("/customer-auth/otp/request", {
      phone_e164: "+919876543210",
    });
    const session = await api.post<Session>("/customer-auth/otp/verify", {
      otp_id: otp.otp_id,
      code: otp.dev_code,
    });
    setAccessToken(session.access_token);
    sessionStorage.setItem("ll.user", JSON.stringify(session.user));

    const patchSpy = vi.spyOn(api, "patch");
    renderRoute(<MyPoints />, "/me", "/me");

    expect(await screen.findByText("Refer a friend")).toBeInTheDocument();
    expect(screen.getByText("Your rewards")).toBeInTheDocument();

    const toggle = screen.getByRole("switch");
    fireEvent.click(toggle);
    await waitFor(() =>
      expect(patchSpy).toHaveBeenCalledWith(expect.stringMatching(/^\/me\/memberships\//), {
        whatsapp_opt_in: false,
      }),
    );
  });

  it("shows error state with retry button when /me/memberships fails", async () => {
    const otp = await api.post<{ otp_id: string; dev_code: string }>("/customer-auth/otp/request", {
      phone_e164: "+919876543210",
    });
    const session = await api.post<Session>("/customer-auth/otp/verify", {
      otp_id: otp.otp_id,
      code: otp.dev_code,
    });
    setAccessToken(session.access_token);
    sessionStorage.setItem("ll.user", JSON.stringify(session.user));

    vi.spyOn(api, "get").mockRejectedValueOnce(new ApiError(500, "internal", "Database unreachable"));
    renderRoute(<MyPoints />, "/me", "/me");

    expect(await screen.findByText("Couldn't load your rewards")).toBeInTheDocument();
    expect(screen.getByText("Database unreachable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, getAccessToken, setAccessToken } from "@/api/client";
import { acceptInviteSchema, ApiError, loginSchema, signupSchema } from "@/api/types";
import { AuthProvider, RequireRole } from "@/auth/AuthProvider";
import { errMsg } from "@/lib/errors";
import AcceptInvite from "./AcceptInvite";
import Signup from "./Signup";

function renderWithProviders(initialEntry: string, element: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <AuthProvider>{element}</AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(async () => {
  setAccessToken(null);
  sessionStorage.clear();
  await api.post("/dev/reset");
  vi.restoreAllMocks();
});

describe("auth schemas & error formatting", () => {
  it("trims login email and signup fields, and accepts lowercase GSTIN", () => {
    expect(loginSchema.parse({ email: "  owner@demo.in ", password: "demo1234" })).toEqual({
      email: "owner@demo.in",
      password: "demo1234",
    });

    const parsedSignup = signupSchema.parse({
      owner_name: "  Asha Rao  ",
      email: " asha@shop.in ",
      password: "password123",
      shop_name: " Sunrise Cafe ",
      category: "cafe",
      state: "Karnataka",
      gst_number: " 29abcde1234f1z5 ",
      outlet_name: " Main ",
      outlet_address: " 100 Ft Rd ",
    });
    expect(parsedSignup.email).toBe("asha@shop.in");
    expect(signupSchema.safeParse({ ...parsedSignup, owner_name: "   " }).success).toBe(false);
    expect(signupSchema.safeParse({ ...parsedSignup, gst_number: "BADGST" }).success).toBe(false);
  });

  it("validates matching password confirmation on acceptInviteSchema", () => {
    expect(
      acceptInviteSchema.safeParse({ name: "", password: "password123", confirm_password: "password999" }).success,
    ).toBe(false);
    expect(
      acceptInviteSchema.safeParse({ name: "Ravi", password: "password123", confirm_password: "password123" }).success,
    ).toBe(true);
  });

  it("formats validation_failed details cleanly via errMsg", () => {
    const err = new ApiError(400, "validation_failed", "Please check the highlighted fields", [
      { path: "email", message: "Enter a valid email" },
      { path: "gst_number", message: "Invalid GSTIN" },
    ]);
    expect(errMsg(err)).toBe("Enter a valid email. Invalid GSTIN");
  });
});

describe("AcceptInvite flow", () => {
  it("shows missing token notice when token query param is absent", () => {
    renderWithProviders(
      "/accept-invite",
      <Routes>
        <Route path="/accept-invite" element={<AcceptInvite />} />
      </Routes>,
    );
    expect(screen.getByText(/missing its token/i)).toBeInTheDocument();
  });

  it("submits acceptInvite and navigates to /login when API returns { ok: true }", async () => {
    const spy = vi.spyOn(api, "post").mockResolvedValueOnce({ ok: true });
    renderWithProviders(
      "/accept-invite?token=tok123",
      <Routes>
        <Route path="/accept-invite" element={<AcceptInvite />} />
        <Route path="/login" element={<div>Login Page</div>} />
      </Routes>,
    );

    const pwInputs = document.querySelectorAll('input[type="password"]');
    fireEvent.change(pwInputs[0], { target: { value: "secret1234" } });
    fireEvent.change(pwInputs[1], { target: { value: "secret1234" } });
    fireEvent.click(screen.getByRole("button", { name: /activate account/i }));

    await waitFor(() => expect(screen.getByText("Login Page")).toBeInTheDocument());
    expect(spy).toHaveBeenCalledWith("/auth/accept-invite", { token: "tok123", password: "secret1234" });
  });

  it("mock accept-invite returns { ok: true }, sends user to /login, and allows login", async () => {
    const owner = await api.post<{ access_token: string }>("/auth/login", { email: "owner@demo.in", password: "demo1234" });
    setAccessToken(owner.access_token);
    const outlets = await api.get<{ id: string }[]>("/outlets");
    const invited = await api.post<{ dev_invite_link?: string }>("/staff", {
      name: "New Cashier",
      email: "cashier.mock@demo.in",
      outlet_id: outlets[0].id,
    });
    setAccessToken(null);

    const token = new URLSearchParams(invited.dev_invite_link!.split("?")[1]).get("token")!;
    renderWithProviders(
      `/accept-invite?token=${token}`,
      <Routes>
        <Route path="/accept-invite" element={<AcceptInvite />} />
        <Route path="/login" element={<div>Login Page</div>} />
      </Routes>,
    );

    const pwInputs = document.querySelectorAll('input[type="password"]');
    fireEvent.change(pwInputs[0], { target: { value: "freshpass123" } });
    fireEvent.change(pwInputs[1], { target: { value: "freshpass123" } });
    fireEvent.click(screen.getByRole("button", { name: /activate account/i }));

    await waitFor(() => expect(screen.getByText("Login Page")).toBeInTheDocument());
    const loggedIn = await api.post<{ access_token: string; user: { email: string } }>("/auth/login", {
      email: "cashier.mock@demo.in",
      password: "freshpass123",
    });
    expect(loggedIn.user.email).toBe("cashier.mock@demo.in");
  });

  it("shows invite_expired guidance when backend rejects expired token", async () => {
    vi.spyOn(api, "post").mockRejectedValueOnce(new ApiError(400, "invite_expired", "Invite link has expired"));
    renderWithProviders(
      "/accept-invite?token=expired",
      <Routes>
        <Route path="/accept-invite" element={<AcceptInvite />} />
      </Routes>,
    );

    const pwInputs = document.querySelectorAll('input[type="password"]');
    fireEvent.change(pwInputs[0], { target: { value: "secret1234" } });
    fireEvent.change(pwInputs[1], { target: { value: "secret1234" } });
    fireEvent.click(screen.getByRole("button", { name: /activate account/i }));

    await waitFor(() => expect(screen.getByText(/Invite link has expired/i)).toBeInTheDocument());
    expect(screen.getByText(/Ask your shop owner to send a fresh invite/i)).toBeInTheDocument();
  });
});

describe("Signup & AuthProvider", () => {
  it("normalizes uppercase GSTIN and jumps back to step 0 on 409 email_taken", async () => {
    renderWithProviders(
      "/signup",
      <Routes>
        <Route path="/signup" element={<Signup />} />
      </Routes>,
    );

    fireEvent.change(screen.getByPlaceholderText("Asha Rao"), { target: { value: "Asha Rao" } });
    fireEvent.change(screen.getByPlaceholderText("you@shop.in"), { target: { value: "owner@demo.in" } });
    fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: "demo1234" } });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    await waitFor(() => expect(screen.getByPlaceholderText("Sunrise Bakery")).toBeInTheDocument());
    fireEvent.change(screen.getByPlaceholderText("Sunrise Bakery"), { target: { value: "Dup Cafe" } });
    fireEvent.change(screen.getByPlaceholderText("29ABCDE1234F1Z5"), { target: { value: "29abcde1234f1z5" } });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    await waitFor(() => expect(screen.getByPlaceholderText("Main branch")).toBeInTheDocument());
    fireEvent.change(screen.getByPlaceholderText("Main branch"), { target: { value: "Main" } });
    fireEvent.change(screen.getByPlaceholderText("Street, area, city"), { target: { value: "100 Ft Road" } });
    fireEvent.click(screen.getByRole("button", { name: /create shop/i }));

    await waitFor(() => expect(screen.getByPlaceholderText("you@shop.in")).toBeInTheDocument());
    expect(screen.getAllByText(/An account with this email exists/i).length).toBeGreaterThan(0);
  });

  it("drops stale ll.user session when accessToken is absent", () => {
    sessionStorage.setItem(
      "ll.user",
      JSON.stringify({ id: "u1", name: "Stale User", email: "s@test.in", role: "owner", shop_id: "s1" }),
    );
    expect(getAccessToken()).toBeNull();
    renderWithProviders(
      "/app",
      <Routes>
        <Route path="/app" element={<RequireRole roles={["owner"]}><div>Secret App</div></RequireRole>} />
        <Route path="/login" element={<div>Redirected Login</div>} />
      </Routes>,
    );
    expect(screen.getByText("Redirected Login")).toBeInTheDocument();
  });
});

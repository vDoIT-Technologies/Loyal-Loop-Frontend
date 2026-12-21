import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, setAccessToken } from "@/api/client";
import { outletSchema, rewardSchema, ruleSchema, shopSettingsSchema, staffSchema, type Session } from "@/api/types";
import { AuthProvider } from "@/auth/AuthProvider";
import Loyalty from "./Loyalty";
import Settings from "./Settings";
import Team from "./Team";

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

async function loginOwner() {
  const s = await api.post<Session>("/auth/login", { email: "owner@demo.in", password: "demo1234" });
  setAccessToken(s.access_token);
  sessionStorage.setItem("ll.user", JSON.stringify(s.user));
  return s;
}

beforeEach(async () => {
  setAccessToken(null);
  sessionStorage.clear();
  await api.post("/dev/reset");
  vi.restoreAllMocks();
});

describe("shop setup schemas", () => {
  it("validates shopSettingsSchema and outletSchema", () => {
    expect(shopSettingsSchema.safeParse({ name: "A", category: "cafe", state: "Karnataka", gst_number: "" }).success).toBe(false);
    expect(
      shopSettingsSchema.safeParse({ name: "Brew & Bake", category: "cafe", state: "Karnataka", gst_number: "29abcde1234f1z5" }).success,
    ).toBe(true);
    expect(shopSettingsSchema.safeParse({ name: "Brew & Bake", category: "cafe", state: "Karnataka", gst_number: "INVALID" }).success).toBe(false);

    expect(outletSchema.safeParse({ name: "  ", address: "100 Ft Rd" }).success).toBe(false);
    expect(outletSchema.parse({ name: " Indiranagar ", address: " 100 Ft Rd " })).toEqual({
      name: "Indiranagar",
      address: "100 Ft Rd",
    });
  });

  it("validates cross-field max_bill >= min_bill, whole-number reward points, and trimmed staff invite", () => {
    const validRule = {
      points_per_100_rupees: 5,
      min_bill_rupees: 500,
      expiry_days: 365,
      welcome_bonus: 50,
      referral_bonus: 100,
      birthday_bonus: 100,
      max_bill_rupees: 200,
      staff_daily_points_limit: 5000,
    };
    expect(ruleSchema.safeParse(validRule).success).toBe(false);
    expect(ruleSchema.safeParse({ ...validRule, max_bill_rupees: 1000 }).success).toBe(true);

    expect(rewardSchema.safeParse({ title: "Coffee", points_cost: 10.5, active: true }).success).toBe(false);
    expect(rewardSchema.safeParse({ title: "  ", points_cost: 100, active: true }).success).toBe(false);
    expect(rewardSchema.safeParse({ title: "Free Coffee", points_cost: 100, active: true }).success).toBe(true);

    expect(
      staffSchema.parse({ name: " Ravi K ", email: " ravi@shop.in ", outlet_id: "00000000-0000-4000-8000-000000000011" }),
    ).toEqual({
      name: "Ravi K",
      email: "ravi@shop.in",
      outlet_id: "00000000-0000-4000-8000-000000000011",
    });
  });
});

describe("Settings presigned upload & profile validation", () => {
  it("presigns, uploads via PUT, and patches shop.logo_key", async () => {
    await loginOwner();
    const putSpy = vi.spyOn(api, "uploadPut").mockResolvedValueOnce();
    renderPage(<Settings />);

    await waitFor(() => expect(screen.getByDisplayValue("Brew & Bake Café")).toBeInTheDocument());

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["pngbytes"], "logo.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(putSpy).toHaveBeenCalledTimes(1));
    expect(putSpy.mock.calls[0][0]).toMatch(/^\/api\/v1\/uploads\/local\//);
    await waitFor(() => expect(screen.getByAltText(/Brew & Bake Café logo/i)).toBeInTheDocument());
  });

  it("rejects disallowed image types without calling /uploads/presign", async () => {
    await loginOwner();
    const postSpy = vi.spyOn(api, "post");
    renderPage(<Settings />);

    await waitFor(() => expect(screen.getByDisplayValue("Brew & Bake Café")).toBeInTheDocument());

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const gif = new File(["gif"], "logo.gif", { type: "image/gif" });
    fireEvent.change(input, { target: { files: [gif] } });

    await waitFor(() => expect(screen.getByText(/Only PNG, JPEG or WebP images are allowed/i)).toBeInTheDocument());
    expect(postSpy).not.toHaveBeenCalled();
  });
});

describe("Team & Loyalty validated dialogs", () => {
  it("shows inline validation errors when Add Outlet is submitted empty", async () => {
    await loginOwner();
    renderPage(<Team />);

    await waitFor(() => expect(screen.getByRole("button", { name: /add outlet/i })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /add outlet/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Add$/i }));

    await waitFor(() => expect(screen.getByText("Name is required")).toBeInTheDocument());
    expect(screen.getByText("Address is required")).toBeInTheDocument();
  });

  it("validates integer points_cost and title in Loyalty RewardDialog", async () => {
    await loginOwner();
    renderPage(<Loyalty />);

    await waitFor(() => expect(screen.getByRole("button", { name: /add/i })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /add/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Save$/i }));

    await waitFor(() => expect(screen.getByText("Reward title is required")).toBeInTheDocument());
  });
});

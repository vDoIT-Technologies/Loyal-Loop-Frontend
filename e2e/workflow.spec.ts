import { expect, test } from "@playwright/test";

// Runs against the dev server and the real API: start the backend on :4000 with seeded demo data first.
// Writes to that backend's database.
test("staff adds points then redeems with OTP", async ({ page }) => {
  await page.goto("/login?as=staff");
  await page.getByPlaceholder("Customer mobile").fill("9876543210");
  await expect(page.getByText("Aarav Sharma")).toBeVisible();
  await page.getByPlaceholder("Bill amount").fill("640");
  await page.getByRole("button", { name: /Add 32 points/ }).click();
  await expect(page.getByText("+32", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Next customer/ })).toBeVisible();

  await page.getByRole("button", { name: "Next customer" }).click();
  await page.getByRole("tab", { name: /Redeem/ }).click();
  await page.getByPlaceholder("Customer mobile").fill("9876543210");
  await page.getByRole("button", { name: /Free Cappuccino/ }).click();
  const hint = await page.getByText(/Dev: code/).innerText();
  await page.getByPlaceholder("••••••").fill(hint.match(/\d{6}/)![0]);
  await page.getByRole("button", { name: /Redeem Free Cappuccino/ }).click();
  await expect(page.getByText(/OTP verified/)).toBeVisible();
});

test("customer joins via QR link and sees points", async ({ page }) => {
  await page.goto("/c/brew-and-bake/join");
  await page.getByPlaceholder("98765 43210").fill("9812312312");
  await page.locator("input[name=name]").fill("Test User");
  await page.locator("input[name=consent]").check();
  await page.getByRole("button", { name: /Join & get points/ }).click();
  const devBanner = page.getByText(/Dev:.*code/);
  await expect(devBanner).toBeVisible();
  const code = (await devBanner.innerText()).match(/(\d{6})/)?.[1] ?? "";
  await page.getByPlaceholder("••••••").fill(code);
  await page.getByRole("button", { name: /Confirm & join/ }).click();
  await expect(page.getByText("You're in!")).toBeVisible();
});

test("owner onboarding: signup → dashboard in one flow", async ({ page }) => {
  await page.goto("/signup");
  await page.locator("input[name=owner_name]").fill("Test Owner");
  await page.locator("input[name=email]").fill(`t${Date.now()}@shop.in`);
  await page.locator("input[name=password]").fill("password123");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.locator("input[name=shop_name]").fill("Test Bakery");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.locator("input[name=outlet_name]").fill("Main");
  await page.locator("input[name=outlet_address]").fill("MG Road, Pune");
  await page.getByRole("button", { name: "Create shop" }).click();
  await expect(page.getByText(/Get set up/)).toBeVisible();
});

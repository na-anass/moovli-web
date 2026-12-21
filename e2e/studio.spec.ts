import { test, expect } from "@playwright/test";

test.describe("studio dashboard surfaces", () => {
  test("schedule page shows the lifecycle/status filters + New Session", async ({ page }) => {
    await page.goto("/studio/schedule", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(/of \d+ shown/)).toBeVisible();
    await expect(page.getByRole("button", { name: "New Session" })).toBeVisible();
  });

  test("branding settings has the photo gallery with upload", async ({ page }) => {
    await page.goto("/studio/settings/branding", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Photo gallery").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Upload photo/ })).toBeVisible();
  });

  // Marketplace is off at launch (V2-02): the page says so and points to the
  // studio's own booking page.
  test("marketplace page shows coming soon and links to the booking page", async ({ page }) => {
    await page.goto("/studio/channels/marketplace", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Coming soon").first()).toBeVisible();
    await expect(page.getByRole("link", { name: /View my booking page/ })).toBeVisible();
  });

  // Recette feedback 2026-12-21: Marketplace stays in the sidebar but can't be opened.
  test("sidebar Marketplace item is shown but not clickable", async ({ page }) => {
    await page.goto("/studio/bookings", { waitUntil: "domcontentloaded" });
    const nav = page.locator("aside, nav").first();
    await expect(page.getByRole("button", { name: /Marketplace/ }).first()).toBeDisabled();
    await expect(nav.locator('a[href="/studio/channels/marketplace"]')).toHaveCount(0);
  });

  // Bookings page: the three KPI cards and the reference column.
  test("bookings page shows the KPI cards and the Ref. column", async ({ page }) => {
    await page.goto("/studio/bookings", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("To check in today")).toBeVisible();
    await page.getByRole("button", { name: "All bookings", exact: true }).first().click();
    await expect(page.getByRole("columnheader", { name: "Ref." })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Offer" })).toBeVisible();
  });

  // rc.10: the bell opens the latest notifications; settings let each member choose.
  test("notification bell and notification settings", async ({ page }) => {
    await page.goto("/studio/bookings", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Notifications" }).first().click();
    await expect(page.getByRole("link", { name: "See all notifications" })).toBeVisible();
    await page.getByRole("link", { name: "See all notifications" }).click();
    await expect(page).toHaveURL(/\/studio\/notifications$/);
    await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();

    await page.goto("/studio/settings/notifications", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("New booking")).toBeVisible();
    await expect(page.getByText("Customer cancellation")).toBeVisible();
    await expect(page.getByRole("switch")).toHaveCount(6);
    await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});

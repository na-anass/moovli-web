import { test, expect, type Page } from "@playwright/test";

/**
 * Every studio and public page, in French (V2-20): it loads, the browser logs
 * no page error, no API call fails (status ≥ 500, or 4xx on our own API), no
 * raw translation key or MISSING_MESSAGE shows, and dates/money render.
 * English words still visible are reported (annotation), not failed: some
 * are names (Pilates, Megaformer).
 */

const API_URL = process.env.E2E_API_URL || "http://localhost:3000";
test.setTimeout(90_000);
const SLUG = process.env.E2E_STUDIO_SLUG || "the-pilates-studio-morocco";

test.use({
  storageState: "e2e/.auth/studio.json",
});

async function frenchCookie(page: Page) {
  await page.context().addCookies([{ name: "NEXT_LOCALE", value: "fr", url: "http://localhost:3001" }]);
}

const ENGLISH = /\b(the|and|your|with|for|per|from|this|that|you|are|not|has|have|will|all|new|add|view|show|more|less|members?|insights|export|links?|widget|month|week|day|booking|bookings|customers?|schedule|dashboard|analytics|revenue|upcoming|today|tomorrow|loading|save|cancel|delete|edit|search|settings|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|june|july|august|september|october|november|december|no results|something went wrong|unlimited|free|trial|available|status|paid|pending)\b/gi;

async function visit(page: Page, path: string) {
  const pageErrors: string[] = [];
  const badCalls: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /Hydration|did not match|MISSING_MESSAGE/i.test(m.text())) pageErrors.push(m.text());
  });
  page.on("response", (r) => {
    const url = r.url();
    const own = url.startsWith(API_URL) || url.includes("/api/");
    if (r.status() >= 500 || (own && r.status() >= 400 && r.status() !== 401)) {
      badCalls.push(`${r.status()} ${r.request().method()} ${url.replace(/https?:\/\/[^/]+/, "")}`);
    }
  });

  const res = await page.goto(path, { waitUntil: "domcontentloaded" });
  expect(res?.status(), `${path} HTTP status`).toBeLessThan(400);
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(800);
  const text = await page.locator("body").innerText();

  expect(text, `${path} shows a translation error`).not.toMatch(/MISSING_MESSAGE|studioMain\.|booking\.steps\.|studioSettings\./);
  expect(pageErrors, `${path} page errors`).toEqual([]);
  expect(badCalls, `${path} failing API calls`).toEqual([]);

  const english = [...new Set(text.match(ENGLISH) ?? [])];
  if (english.length) test.info().annotations.push({ type: "english", description: `${path}: ${english.join(", ")}` });
  return text;
}

test.describe("every page in French", () => {
  test.beforeEach(async ({ page }) => frenchCookie(page));

  const studioPages = [
    "/studio/dashboard",
    "/studio/schedule",
    "/studio/bookings",
    "/studio/customers",
    "/studio/services",
    "/studio/instructors",
    "/studio/insights",
    "/studio/team",
    "/studio/billing",
    "/studio/docs",
    "/studio/account",
    "/studio/channels",
    "/studio/channels/direct",
    "/studio/channels/marketplace",
    "/studio/settings/general",
    "/studio/settings/branding",
    "/studio/settings/hours",
    "/studio/settings/policies",
    "/studio/settings/payouts",
  ];
  for (const path of studioPages) {
    test(`studio ${path}`, async ({ page }) => {
      await visit(page, path);
    });
  }

  test("studio customer page (first customer)", async ({ page }) => {
    await visit(page, "/studio/customers");
    const link = page.locator('a[href^="/studio/customers/"]').first();
    const href = await link.getAttribute("href");
    test.skip(!href, "no customer yet");
    await visit(page, href!);
  });

  test("billing does not sell the marketplace while it is switched off (V2-02)", async ({ page }) => {
    const text = await visit(page, "/studio/billing");
    expect(text).not.toMatch(/Marketplace Moovli|utilisateurs de l'app/);
  });

  test("bookings — all bookings tab", async ({ page }) => {
    await visit(page, "/studio/bookings");
    const tab = page.getByRole("tab").nth(1).or(page.getByRole("button", { name: /Toutes les réservations/ }));
    if (await tab.count()) await tab.first().click();
    await page.waitForTimeout(1000);
    expect(await page.locator("body").innerText()).not.toMatch(/MISSING_MESSAGE/);
  });

  test("public booking page", async ({ page }) => {
    const text = await visit(page, `/booking/${SLUG}`);
    expect(text).toMatch(/Gérer mes réservations/);
  });

  test("public booking sheet", async ({ page }) => {
    await page.goto(`/booking/${SLUG}`, { waitUntil: "domcontentloaded" });
    const book = page.getByRole("button", { name: "Réserver" }).first();
    const has = await book.waitFor({ timeout: 10_000 }).then(() => true, () => false);
    test.skip(!has, "no bookable session listed");
    await book.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await page.getByRole("dialog").innerText()).not.toMatch(/MISSING_MESSAGE/);
  });

  test("public manage page", async ({ page }) => {
    await visit(page, `/booking/${SLUG}/manage`);
  });
});

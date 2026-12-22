import fs from "fs";
import path from "path";
import { test, expect, type APIRequestContext } from "@playwright/test";

/**
 * Public booking page → desk check-in, v2.0.0 (V2-13/14/20):
 *   1. the studio publishes a session starting in ~40 min (check-in opens 1 h before)
 *   2. a guest books it in 3 steps: session, email code (read from Mailpit) +
 *      contact, offer (single) → confirmation with QR
 *   3. the studio scans the code on /studio/bookings → checked in
 *
 * Local stack only: web :3001, API :3000, Supabase :54321, Mailpit :54324.
 */

const API_URL = process.env.E2E_API_URL || "http://localhost:3000";
const MAILPIT = process.env.E2E_MAILPIT_URL || "http://127.0.0.1:54324/api/v1";
const SLUG = process.env.E2E_STUDIO_SLUG || "the-pilates-studio-morocco";
const STUDIO_EMAIL = process.env.STUDIO_EMAIL || "studio@moovli.local";
const STUDIO_PASSWORD = process.env.STUDIO_PASSWORD || "moovli12345";

const env = Object.fromEntries(
  fs
    .readFileSync(path.join(__dirname, "../.env.local"), "utf8")
    .split("\n")
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);

async function studioToken(api: APIRequestContext): Promise<string> {
  const res = await api.post(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY },
    data: { email: STUDIO_EMAIL, password: STUDIO_PASSWORD },
  });
  expect(res.ok(), "studio login").toBeTruthy();
  return (await res.json()).access_token;
}

/** A published direct session starting ~40 minutes from now (studio wall clock). */
async function createSoonSession(api: APIRequestContext, token: string) {
  const entity = await (await api.get(`${API_URL}/api/entities/slug/${SLUG}`)).json();
  const entityId = entity.data.id as string;
  const services = await (
    await api.get(`${API_URL}/api/studio/${entityId}/services`, { headers: { Authorization: `Bearer ${token}` } })
  ).json();
  const serviceId = (services.data?.[0] ?? services.data?.services?.[0])?.id as string;
  expect(serviceId, "a service exists").toBeTruthy();

  // Sessions store Casablanca wall-clock time, sent with a "Z" suffix.
  const wall = new Date(Date.now() + 40 * 60_000).toLocaleString("sv-SE", { timeZone: "UTC" });
  const start = new Date(`${wall.replace(" ", "T").slice(0, 16)}:00Z`);
  const end = new Date(start.getTime() + 60 * 60_000);
  const res = await api.post(`${API_URL}/api/studio/${entityId}/sessions`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      service_id: serviceId,
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      capacity: 5,
      price_mad: 90,
      publish: true,
      publish_to_channel_types: ["direct_hosted"],
    },
  });
  expect(res.ok(), "session created").toBeTruthy();
  const json = await res.json();
  // "HH:MM" as the desk shows it (studio wall clock).
  const startLabel = wall.slice(11, 16);
  return { entityId, sessionId: (json.data?.id ?? json.data?.[0]?.id) as string, startLabel };
}

async function codeFor(api: APIRequestContext, email: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const list = await (await api.get(`${MAILPIT}/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    const id = list?.messages?.[0]?.ID;
    if (id) {
      const msg = await (await api.get(`${MAILPIT}/message/${id}`)).json();
      const code = (msg.Text as string).match(/\b(\d{6})\b/)?.[1];
      if (code) return code;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no code email for ${email}`);
}

test.describe("direct-channel booking flow", () => {
  test("guest books in 3 steps (email code) → QR → studio scans → checked in", async ({ page, request }) => {
    const token = await studioToken(request);
    const { entityId, sessionId, startLabel } = await createSoonSession(request, token);

    const stamp = Date.now();
    const guestName = `E2E Flow ${stamp}`;
    const guestEmail = `e2e.flow.${stamp}@example.com`;

    try {
      // --- 1. Guest books on the public session page ---
      await page.goto(`/booking/${SLUG}/session/${sessionId}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: "Continue" }).click(); // step 1 → 2

      await page.locator('input[type="email"]').fill(guestEmail);
      await page.getByRole("button", { name: "Get a code" }).click();
      await page.getByPlaceholder("123456").fill(await codeFor(request, guestEmail));
      await page.getByRole("button", { name: "Verify" }).click();

      await page.locator('input[autocomplete="name"]').fill(guestName);
      await page.locator('input[type="tel"]').fill("0612345678");
      await page.getByRole("button", { name: "Continue" }).click(); // step 2 → 3

      const [bookingResp] = await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/booking/reserve") && r.request().method() === "POST"),
        page.getByRole("button", { name: /Reserve/ }).click(),
      ]);
      expect(bookingResp.ok(), "booking POST succeeds").toBeTruthy();
      const code = (await bookingResp.json()).data.qrCode as string;
      expect(code).toMatch(/^BK-/);

      // --- 2. Confirmation shows the QR + reference ---
      await expect(page.getByText("Booking confirmed")).toBeVisible();
      await expect(page.getByText(code)).toBeVisible();

      // --- 3. Studio scans the code on /studio/bookings → checked in ---
      await page.goto("/studio/bookings", { waitUntil: "domcontentloaded" });
      const scan = page.getByPlaceholder(/Scan or type booking code/);
      await scan.fill(code);
      await page.getByRole("button", { name: "Check in", exact: true }).first().click();
      await expect(page.getByText(new RegExp(`Checked in.*${code}`))).toBeVisible();

      // --- 4. Check-in du jour (rc.11 UX): grid card, ⋯ menu, undo, list switch ---
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: new RegExp(`^${startLabel}`) }).first().click();
      await page.getByRole("button", { name: "Grid", exact: true }).click();
      const card = page.locator("div.rounded-2xl", { hasText: guestName });
      await expect(card.getByText(/Arrived at \d{2}:\d{2}/)).toBeVisible();

      // ⋯ → back to "not marked": the card can be tapped again; Undo restores.
      await card.getByRole("button", { name: "More actions" }).click();
      await page.getByRole("menuitem", { name: /not marked/ }).click();
      await expect(card.getByText("Tap to check in")).toBeVisible();
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(card.getByText(/Arrived at/)).toBeVisible();

      // List view: the Present side of the switch is on.
      await page.getByRole("button", { name: "List", exact: true }).click();
      const row = page.locator("li", { hasText: guestName });
      await expect(row.getByRole("button", { name: "Present" })).toHaveAttribute("aria-pressed", "true");
      // Absent is not possible before the session starts.
      await expect(row.getByRole("button", { name: "Absent" })).toBeDisabled();
      await page.getByRole("button", { name: "Grid", exact: true }).click();
    } finally {
      // Leave the planning clean (no customer email: the session is just removed from sale).
      await request.post(`${API_URL}/api/studio/${entityId}/sessions/${sessionId}/cancel?scope=single`, {
        headers: { Authorization: `Bearer ${token}` },
      });
    }
  });
});

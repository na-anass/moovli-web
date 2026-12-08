import fs from "fs";
import path from "path";
import { test, expect, type APIRequestContext, type Browser } from "@playwright/test";

/**
 * Cancellation as a customer sees it (V2-15 / V2-17), in French:
 *   1. a booking is made (API) → its confirmation email has a signed link
 *   2. a fresh visitor opens that link → "Gérer mes réservations" lists the
 *      booking without asking for a code → Annuler → "Oui, annuler"
 *   3. the ticket page says "Annulée", shows no QR code and no manage button
 *   4. without the link, the page asks for the email code, then shows nothing upcoming
 *   5. the studio's customer page shows the cancelled booking
 * Local stack only: web :3001, API :3000, Supabase :54321, Mailpit :54324.
 */

const API_URL = process.env.E2E_API_URL || "http://localhost:3000";
const WEB = "http://localhost:3001";
const MAILPIT = process.env.E2E_MAILPIT_URL || "http://127.0.0.1:54324/api/v1";
const SLUG = process.env.E2E_STUDIO_SLUG || "the-pilates-studio-morocco";
const STUDIO_EMAIL = process.env.STUDIO_EMAIL || "studio@moovli.local";
const STUDIO_PASSWORD = process.env.STUDIO_PASSWORD || "moovli12345";
test.setTimeout(120_000);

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

/** Latest Mailpit message to `to` whose subject contains `subject`. */
async function mail(api: APIRequestContext, to: string, subject = ""): Promise<string> {
  const q = `to:${to}${subject ? ` subject:"${subject}"` : ""}`;
  for (let i = 0; i < 20; i++) {
    const list = await (await api.get(`${MAILPIT}/search?query=${encodeURIComponent(q)}`)).json();
    const id = list?.messages?.[0]?.ID;
    if (id) return (await (await api.get(`${MAILPIT}/message/${id}`)).json()).Text as string;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no email "${subject}" for ${to}`);
}

const codeIn = (text: string) => text.match(/\b(\d{6})\b/)![1];

/** Fresh signed-out browser, French. */
async function visitor(browser: Browser) {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  await context.addCookies([{ name: "NEXT_LOCALE", value: "fr", url: WEB }]);
  return { context, page: await context.newPage() };
}

test.describe("customer cancels a booking", () => {
  // One booking, three steps in order.
  test.describe.configure({ mode: "serial" });
  let token = "";
  let entityId = "";
  let sessionId = "";
  const email = `e2e.cancel.${Date.now().toString(36)}@test.local`;
  let qrCode = "";
  let bookingId = "";

  test.beforeAll(async ({ request }) => {
    token = await studioToken(request);
    entityId = (await (await request.get(`${API_URL}/api/entities/slug/${SLUG}`)).json()).data.id;
    // Same lookup as the booking page (public read of the studio's direct channel).
    const channels = await (
      await request.get(
        `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/channels?slug=eq.${SLUG}&type=eq.direct_hosted&select=id`,
        { headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY } },
      )
    ).json();
    const channelId = channels[0].id as string;
    const services = await (
      await request.get(`${API_URL}/api/studio/${entityId}/services`, { headers: { Authorization: `Bearer ${token}` } })
    ).json();
    const serviceId = (services.data?.[0] ?? services.data?.services?.[0])?.id as string;

    // A session in 3 days, outside the free-cancel window.
    const start = new Date();
    start.setUTCDate(start.getUTCDate() + 3);
    start.setUTCHours(9, Math.floor(Math.random() * 59), 0, 0);
    const created = await request.post(`${API_URL}/api/studio/${entityId}/sessions`, {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        service_id: serviceId,
        start_time: start.toISOString(),
        end_time: new Date(start.getTime() + 3_600_000).toISOString(),
        capacity: 5,
        price_mad: 120,
        publish: true,
        publish_to_channel_types: ["direct_hosted"],
      },
    });
    const cj = await created.json();
    sessionId = cj.data?.id ?? cj.data?.[0]?.id;

    // Book it as a guest (email code read from Mailpit).
    await request.post(`${API_URL}/api/bookings/verify-email/send`, { data: { email, entityId } });
    const check = await request.post(`${API_URL}/api/bookings/verify-email/check`, {
      data: { email, code: codeIn(await mail(request, email)) },
    });
    const verificationToken = (await check.json()).data.token;
    const booked = await request.post(`${API_URL}/api/bookings`, {
      headers: { "Accept-Language": "fr" },
      data: {
        sessionId,
        entityId,
        serviceId,
        channelId,
        guestEmail: email,
        guestName: "Nadia Test",
        guestPhone: `06${String(Date.now()).slice(-8)}`,
        verificationToken,
      },
    });
    const bj = await booked.json();
    expect(booked.status(), JSON.stringify(bj)).toBe(201);
    qrCode = bj.data.qrCode;
    bookingId = bj.data.bookingId;
  });

  test.afterAll(async ({ request }) => {
    if (sessionId) {
      await request.post(`${API_URL}/api/studio/${entityId}/sessions/${sessionId}/cancel?scope=single`, {
        headers: { Authorization: `Bearer ${token}` },
      });
    }
  });

  test("from the email link: list, cancel, ticket says Annulée", async ({ browser, request }) => {
    const confirmation = await mail(request, email, "confirm");
    const link = confirmation.match(/https?:\/\/\S+\/api\/booking\/link\?\S+/)?.[0]?.replace(/[)\]>]+$/, "");
    expect(link, "manage link in the confirmation email").toBeTruthy();

    const { context, page } = await visitor(browser);
    await page.goto(link!.replace(/&amp;/g, "&"));
    await expect(page).toHaveURL(new RegExp(`/booking/${SLUG}/manage`));
    // Signed in by the link: no code asked, the booking is listed.
    await expect(page.getByRole("heading", { name: "À venir" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("120")).toBeVisible();

    await page.getByRole("button", { name: "Annuler la réservation" }).first().click();
    await expect(page.getByText(/gratuite|sans frais|rien/i).first()).toBeVisible();
    await page.getByRole("button", { name: "Oui, annuler" }).click();
    await expect(page.getByText("Réservation annulée. Votre place est libérée.")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Annuler la réservation" })).toHaveCount(0);

    // Customer email
    expect(await mail(request, email, "Annulation")).toMatch(/annul/i);

    // Ticket page
    await page.goto(`/t/${qrCode}`);
    await expect(page.getByText("Annulée")).toBeVisible();
    await expect(page.locator("div.bg-white svg")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Gérer/ })).toHaveCount(0);
    await context.close();
  });

  test("without the link: email code, then nothing upcoming", async ({ browser, request }) => {
    const { context, page } = await visitor(browser);
    await page.goto(`/booking/${SLUG}/manage`);
    await page.getByPlaceholder(/@/).fill(email);
    const count = async () =>
      (await (await request.get(`${MAILPIT}/search?query=${encodeURIComponent(`to:${email}`)}`)).json()).messages_count ?? 0;
    const before = await count();
    await page.getByRole("button", { name: /Recevoir|Envoyer|code/i }).first().click();
    // Wait for the NEW code email (an older one exists from the booking).
    await expect.poll(count, { timeout: 10_000 }).toBeGreaterThan(before);
    const code = codeIn(await mail(request, email));
    await page.getByPlaceholder("123456").fill(code);
    await page.getByRole("button", { name: /Vérifier|Valider/i }).click();
    await expect(page.getByRole("heading", { name: "À venir" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Annuler la réservation" })).toHaveCount(0);
    await context.close();
  });

  test("studio: the customer page shows the booking as cancelled", async ({ page, request }) => {
    const res = await request.get(`${API_URL}/api/studio/${entityId}/customers?search=${encodeURIComponent(email)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await res.json();
    const list = json.data?.customers ?? json.data?.items ?? json.data ?? [];
    const customerId = (Array.isArray(list) ? list : []).find((c: { email?: string }) => c.email === email)?.id;
    expect(customerId, `customer for ${bookingId}`).toBeTruthy();
    await page.context().addCookies([{ name: "NEXT_LOCALE", value: "fr", url: WEB }]);
    await page.goto(`/studio/customers/${customerId}`);
    await expect(page.getByText("Nadia Test").first()).toBeVisible({ timeout: 15_000 });
    const tab = page.getByRole("tab", { name: /Séances|Réservations/ });
    if (await tab.count()) await tab.first().click();
    await expect(page.getByText(/Annulée/).first()).toBeVisible();
  });
});

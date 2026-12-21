import { test, expect } from "@playwright/test";

// The calendar follows the APP language, not the browser's (team feedback
// 2026-12-21: the native date picker stayed in English on a French page).
test.use({ locale: "en-US" });

test("date picker is in French on a French page, even in an English browser", async ({ page, context }) => {
  await context.addCookies([{ name: "NEXT_LOCALE", value: "fr", url: "http://localhost:3001" }]);
  await page.goto("/studio/bookings", { waitUntil: "domcontentloaded" });

  // Desk day picker: the field shows a French date, the calendar French names.
  const trigger = page.locator('[data-slot="popover-trigger"]').first();
  await expect(trigger).toBeVisible();
  await trigger.click();
  const cal = page.locator('[data-slot="popover-content"]');
  await expect(cal).toBeVisible();
  await expect(cal.getByText("Aujourd'hui")).toBeVisible();
  await expect(cal).toContainText(/janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre/i);
  await expect(cal).toContainText(/lu/i);
  await expect(cal).not.toContainText(/January|February|March|April|May|June|July|August|September|October|November|December/);

  // Picking another day moves the desk to that day.
  const before = await trigger.innerText();
  await cal.getByRole("button", { name: /suivant|next/i }).first().click();
  await cal.locator("td button").nth(10).click();
  await expect(trigger).not.toHaveText(before);
});

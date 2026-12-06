import { getRequestConfig } from "next-intl/server";
import { cookies } from "next/headers";

export const locales = ["en", "fr"] as const;
export type Locale = (typeof locales)[number];
// French-first product (V2-01): visitors with no cookie (booking page,
// ticket) see French. Logged-in users get their saved language (middleware).
export const defaultLocale: Locale = "fr";
export const LOCALE_COOKIE = "NEXT_LOCALE";

export function isLocale(value: string | undefined | null): value is Locale {
  return value === "en" || value === "fr";
}

/**
 * next-intl in "without i18n routing" mode: the active locale comes from the
 * `NEXT_LOCALE` cookie (set by the account language switcher / middleware),
 * not from the URL. Falls back to French.
 */
export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const cookieLocale = cookieStore.get(LOCALE_COOKIE)?.value;
  const locale: Locale = isLocale(cookieLocale) ? cookieLocale : defaultLocale;

  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});

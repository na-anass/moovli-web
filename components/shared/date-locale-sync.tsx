"use client";

import { setDefaultDateLocale } from "@/lib/datetime";

/**
 * Sets the default language of lib/datetime formatters to the active locale
 * (V2-01). Runs during render — before the rest of the tree, on the server and
 * in the browser — so dates render in the same language on both sides.
 */
export function DateLocaleSync({ locale }: { locale: string }) {
  setDefaultDateLocale(locale);
  return null;
}

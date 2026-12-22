// ============================================================================
// Unified date/time utilities
// ----------------------------------------------------------------------------
// Single source of truth for formatting/converting session/booking times.
//
// IMPORTANT — `sessions.start_time`/`end_time` are `timestamp WITHOUT time zone`
// (naive WALL-CLOCK), and the API returns them WITHOUT an offset, e.g.
// "2026-04-09T08:00:00". So the convention is:
//
//   • A time means the studio's wall-clock — "08:00" is 8 AM at the studio,
//     full stop. No timezone math is applied anywhere.
//   • WRITE: send the typed wall-clock as `YYYY-MM-DDTHH:mm:00Z`. The naive
//     column drops the `Z` and stores the face value. (The `Z` is only there so
//     it passes the API's `z.string().datetime()` validation.) Do NOT use
//     `toISOString()` — that applies the browser's UTC offset and shifts the
//     stored time (e.g. 08:00 → 07:00 in UTC+1).
//   • READ/DISPLAY: `new Date("...T08:00:00")` (no offset) is parsed as local,
//     so `toLocaleTimeString`/`getHours` render the face value in ANY browser.
//     This makes display correct and timezone-agnostic.
// ============================================================================

import {
  addDays as dfAddDays,
  differenceInMinutes,
  isSameDay,
  startOfWeek,
} from "date-fns";

/**
 * Locale used when a caller doesn't pass one (V2-01). French by default (the
 * product is French-first); <DateLocaleSync> in the root layout sets it to the
 * active next-intl locale while rendering, so every date follows the language
 * the viewer chose. Callers that pass `locale` explicitly are unaffected.
 */
let defaultLocale = "fr-FR";

export const setDefaultDateLocale = (locale: string | undefined) => {
  defaultLocale = locale === "en" ? "en-GB" : "fr-FR";
};

/** The page's Intl locale ("fr-FR" / "en-GB"), shared with lib/money. */
export const getDefaultIntlLocale = (): string => defaultLocale;

/**
 * Map the app locale ("en"/"fr", from next-intl) to a BCP-47 tag for Intl.
 * Callers thread the value from `useLocale()` so weekday/month names localize
 * (e.g. the planning calendar showing "lun." instead of "Mon"). Passing it
 * explicitly keeps SSR and client output identical (no hydration mismatch).
 */
const resolveLocale = (locale?: string): string =>
  locale === "fr" ? "fr-FR" : locale === "en" ? "en-GB" : defaultLocale;

/** undefined = viewer's local timezone. Set to an IANA zone to pin display tz. */
const DISPLAY_TIME_ZONE: string | undefined = undefined;

/** Shown when a value is null/undefined/unparseable. */
const PLACEHOLDER = "—";

export type DateInput = string | number | Date | null | undefined;

const toDate = (value: DateInput): Date | null => {
  if (value == null) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** The single Intl chokepoint — all display formatters go through here. */
const fmt = (
  value: DateInput,
  options: Intl.DateTimeFormatOptions,
  locale?: string,
): string => {
  const d = toDate(value);
  if (!d) return PLACEHOLDER;
  return d.toLocaleString(resolveLocale(locale), { ...options, timeZone: DISPLAY_TIME_ZONE });
};

/**
 * Extract individual field VALUES (weekday name, day, month name, …) for a date.
 * Field values are stable across ICU versions; only the punctuation/literals that
 * `toLocaleString` inserts BETWEEN them vary (e.g. Node renders "Monday 14 …"
 * while browsers render "Monday, 14 …"). Composing our own strings from these
 * parts — with separators WE control — keeps server and client output identical
 * and avoids React hydration mismatches on SSR-rendered dates.
 */
const partsOf = (
  d: Date,
  options: Intl.DateTimeFormatOptions,
  locale?: string,
): Record<string, string> => {
  const dtf = new Intl.DateTimeFormat(resolveLocale(locale), { ...options, timeZone: DISPLAY_TIME_ZONE });
  const out: Record<string, string> = {};
  for (const p of dtf.formatToParts(d)) {
    if (p.type !== "literal") out[p.type] = p.value;
  }
  return out;
};

// ----------------------------------------------------------------------------
// DISPLAY — read a true-UTC instant, render in the viewer's local timezone.
// ----------------------------------------------------------------------------

/** "09:00" */
export const formatTime = (value: DateInput, locale?: string): string =>
  fmt(value, { hour: "2-digit", minute: "2-digit" }, locale);

/** "7 Sep 2026" */
export const formatDate = (value: DateInput, locale?: string): string =>
  fmt(value, { day: "numeric", month: "short", year: "numeric" }, locale);

/** "7 September 2026" */
export const formatDateLong = (value: DateInput, locale?: string): string =>
  fmt(value, { day: "numeric", month: "long", year: "numeric" }, locale);

/**
 * "Monday, 7 September 2026" — composed from parts (not toLocaleString) so the
 * comma after the weekday is OURS and identical on server + client. See partsOf.
 */
export const formatDateFull = (value: DateInput, locale?: string): string => {
  const d = toDate(value);
  if (!d) return PLACEHOLDER;
  const p = partsOf(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" }, locale);
  return `${p.weekday}, ${p.day} ${p.month} ${p.year}`;
};

/** "Mon, 7 Sep" — composed from parts (SSR-safe, see formatDateFull). */
export const formatWeekdayShort = (value: DateInput, locale?: string): string => {
  const d = toDate(value);
  if (!d) return PLACEHOLDER;
  const p = partsOf(d, { weekday: "short", day: "numeric", month: "short" }, locale);
  return `${p.weekday}, ${p.day} ${p.month}`;
};

/** "Mon, 7 Sep, 09:00" — composed from parts (SSR-safe, see formatDateFull). */
export const formatDateTime = (value: DateInput, locale?: string): string => {
  const d = toDate(value);
  if (!d) return PLACEHOLDER;
  const p = partsOf(d, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }, locale);
  return `${p.weekday}, ${p.day} ${p.month}, ${p.hour}:${p.minute}`;
};

/** "09:00 – 10:00" */
export const formatTimeRange = (start: DateInput, end: DateInput): string =>
  `${formatTime(start)} – ${formatTime(end)}`;

/** "in 2 hours" / "3 days ago" */
export const formatRelative = (value: DateInput, locale?: string): string => {
  const d = toDate(value);
  if (!d) return PLACEHOLDER;
  // Intl's relative-time wording, in the active language.
  const rtf = new Intl.RelativeTimeFormat(resolveLocale(locale), { numeric: "auto" });
  const diffMin = Math.round((d.getTime() - Date.now()) / 60_000);
  const abs = Math.abs(diffMin);
  if (abs < 60) return rtf.format(diffMin, "minute");
  if (abs < 60 * 24) return rtf.format(Math.round(diffMin / 60), "hour");
  if (abs < 60 * 24 * 30) return rtf.format(Math.round(diffMin / 1440), "day");
  if (abs < 60 * 24 * 365) return rtf.format(Math.round(diffMin / 43200), "month");
  return rtf.format(Math.round(diffMin / 525600), "year");
};

/**
 * Escape hatch for bespoke field combinations (e.g. calendar-nav labels) that
 * don't warrant a named helper. Locale and timezone stay fixed — callers choose
 * only WHICH fields to show, not the locale, so the app stays consistent.
 */
export const formatDateCustom = (
  value: DateInput,
  options: Intl.DateTimeFormatOptions,
  locale?: string,
): string => fmt(value, options, locale);

// ----------------------------------------------------------------------------
// FORMS — wall-clock ↔ instant boundary (viewer-local). Centralized because
// this is where the timezone bug used to live.
// ----------------------------------------------------------------------------

/** `YYYY-MM-DD` for a Date in the viewer's local timezone (matches <input type=date>). */
export const localDateStr = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

/** ISO instant → local "YYYY-MM-DD" for <input type=date>. */
export const toDateInput = (value: DateInput): string => {
  const d = toDate(value);
  return d ? localDateStr(d) : "";
};

/** Naive instant → "HH:mm" for <input type=time> (face value, no offset). */
export const toTimeInput = (value: DateInput): string => {
  const d = toDate(value);
  return d ? d.toTimeString().slice(0, 5) : "";
};

/**
 * Date + "HH:mm" the user typed → an API-bound wall-clock string. Sends the
 * FACE VALUE with a trailing `Z` (so it passes `z.string().datetime()`); the
 * `timestamp without time zone` column drops the `Z` and stores "08:00" as-is.
 * Deliberately NOT `toISOString()` — that would apply the browser's UTC offset
 * and shift the stored time (08:00 → 07:00 in UTC+1).
 */
export const localInputsToISO = (dateStr: string, timeStr: string): string =>
  `${dateStr}T${timeStr}:00Z`;

// ----------------------------------------------------------------------------
// CALENDAR / MATH — backed by date-fns; stop hand-rolling these.
// ----------------------------------------------------------------------------

/** Whether a session wall-clock value is in the past (compared with the studio clock). */
export const isPast = (value: DateInput): boolean => {
  const d = toDate(value);
  return d ? d.getTime() < studioNow().getTime() : false;
};

/** Same local calendar day? */
export const isSameLocalDay = (a: Date, b: Date): boolean => isSameDay(a, b);

/** Whole minutes between two instants (end − start). */
export const durationMinutes = (start: DateInput, end: DateInput): number => {
  const s = toDate(start);
  const e = toDate(end);
  return s && e ? differenceInMinutes(e, s) : 0;
};

/** Monday-anchored start of the local week (00:00 local). */
export const startOfWeekLocal = (d: Date): Date => startOfWeek(d, { weekStartsOn: 1 });

/** Add `n` days, preserving local wall-clock. */
export const addDays = (d: Date, n: number): Date => dfAddDays(d, n);

/** Minutes since local midnight for an instant — for calendar positioning. */
export const localMinutesOfDay = (value: DateInput): number => {
  const d = toDate(value);
  return d ? d.getHours() * 60 + d.getMinutes() : 0;
};

// ----------------------------------------------------------------------------
// "HH:mm" string helpers (timezone-free clock arithmetic).
// ----------------------------------------------------------------------------

/** "09:00" + 90 → "10:30" (wraps at 24h). */
export const addMinutesToTime = (time: string, minutes: number): string => {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

/** Minutes between two "HH:mm" clock strings (end − start). */
export const minutesBetweenTimes = (start: string, end: string): number => {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  return eh * 60 + em - (sh * 60 + sm);
};

// ----------------------------------------------------------------------------
// STUDIO CLOCK — independent of the browser's time-zone data.
// Session times come from the API as naive wall-clock strings
// ("2026-12-22T12:16:00", Moroccan time). Morocco is on UTC (rc.5), but a
// browser with time-zone data older than 2026c still puts "Africa/Casablanca"
// at +01, so `new Date(naive)` would be an hour off when COMPARED with now.
// Use these for "has it started / ended?" and for showing real instants
// (e.g. checked_in_at) in studio time.
// ----------------------------------------------------------------------------

/**
 * "Now" on the studio's wall-clock, in the SAME frame as `new Date(naive)`:
 * its local fields (getHours, toDateString, localDateStr…) are the studio's
 * current date and time. Compare it with `new Date(session.start_time)`
 * instead of `new Date()` / `Date.now()`, which drift by the browser's offset
 * (a browser with old tz data puts Casablanca at +01 → one hour off).
 * Studio time = UTC (Morocco).
 */
export const studioNow = (): Date => {
  const n = new Date();
  return new Date(
    n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(),
    n.getUTCHours(), n.getUTCMinutes(), n.getUTCSeconds(), n.getUTCMilliseconds(),
  );
};

/** Today's date at the studio, "YYYY-MM-DD". */
export const studioTodayStr = (): string => localDateStr(studioNow());

/** Epoch ms of a studio wall-clock value (naive → read as studio time = UTC). */
export const studioInstantMs = (value: string | null | undefined): number => {
  if (!value) return NaN;
  const naive = !/(Z|[+-]\d{2}:?\d{2})$/.test(value);
  return Date.parse(naive ? `${value}Z` : value);
};

/** "09:42" — a real instant (timestamptz) shown in studio time. */
export const formatStudioClock = (value: string | null | undefined, locale?: string): string => {
  const ms = studioInstantMs(value);
  if (Number.isNaN(ms)) return "—";
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(ms);
};

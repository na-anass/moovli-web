// Server-only helpers for the booking page's verified-email cookie (V2-13).
// The API signs a token after the customer enters the emailed code; we keep
// it in an httpOnly cookie on the booking domain for 30 days, so JavaScript
// on the page never sees it, and attach it to guest bookings server-side.

import type { NextRequest, NextResponse } from "next/server";

export const VERIFIED_COOKIE = "moovli_verified";
const MAX_AGE = 30 * 24 * 60 * 60;

export const API_BASE = process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";

export const setVerifiedCookie = (res: NextResponse, token: string) => {
  res.cookies.set(VERIFIED_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
};

export const clearVerifiedCookie = (res: NextResponse) => {
  res.cookies.set(VERIFIED_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
};

/**
 * Headers forwarded to the API (language for emails, client IP for rate
 * limits). The language is the one shown on the page (NEXT_LOCALE cookie,
 * French by default), not the browser's, so emails match the page (V2-01).
 */
export const forwardHeaders = (req: NextRequest): Record<string, string> => {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  h["Accept-Language"] = req.cookies.get("NEXT_LOCALE")?.value === "en" ? "en" : "fr";
  const ip = req.headers.get("x-forwarded-for");
  if (ip) h["X-Forwarded-For"] = ip;
  return h;
};

/**
 * Forward a booking-page call to the API with the verified-email token from
 * the cookie (V2-15). 401 EMAIL_NOT_VERIFIED when there is no cookie.
 */
export const forwardWithToken = async (req: NextRequest, path: string, body: Record<string, unknown>) => {
  const { NextResponse } = await import("next/server");
  const token = req.cookies.get(VERIFIED_COOKIE)?.value;
  if (!token) {
    return NextResponse.json(
      { success: false, message: "Please verify your email first", details: { code: "EMAIL_NOT_VERIFIED" } },
      { status: 401 },
    );
  }
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: forwardHeaders(req),
    body: JSON.stringify({ ...body, token }),
  });
  const json = await res.json().catch(() => ({}));
  return NextResponse.json(json, { status: res.status });
};

// GET /api/booking/link?k=<token>&to=/booking/<slug>/manage
// Signed link from the confirmation email (V2-15): checks the token with the
// API, keeps it in the httpOnly cookie (same as a code check) and opens the
// page. Only booking-page paths are accepted as a destination.
import { NextRequest, NextResponse } from "next/server";
import { API_BASE, forwardHeaders, setVerifiedCookie } from "@/lib/booking/verified-email";
import { publicOrigin } from "@/lib/public-origin";

export async function GET(req: NextRequest) {
  const k = req.nextUrl.searchParams.get("k") ?? "";
  const to = req.nextUrl.searchParams.get("to") ?? "";
  const dest = /^\/booking\/[a-z0-9-]+(\/manage)?$/i.test(to) ? to : "/";
  const res = NextResponse.redirect(new URL(dest, publicOrigin(req)));
  if (!k) return res;
  const check = await fetch(`${API_BASE}/api/bookings/verify-email/whoami`, {
    method: "POST",
    headers: forwardHeaders(req),
    body: JSON.stringify({ token: k }),
  }).catch(() => null);
  if (check?.ok) setVerifiedCookie(res, k);
  return res;
}

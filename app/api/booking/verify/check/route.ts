// POST { email, code } → on success, keep the signed token in an httpOnly
// cookie for 30 days. The token itself is never returned to the page.
import { NextRequest, NextResponse } from "next/server";
import { API_BASE, forwardHeaders, setVerifiedCookie } from "@/lib/booking/verified-email";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const res = await fetch(`${API_BASE}/api/bookings/verify-email/check`, {
    method: "POST",
    headers: forwardHeaders(req),
    body: JSON.stringify({ email: body.email, code: body.code }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json?.data?.token) {
    return NextResponse.json(json, { status: res.status || 400 });
  }
  const out = NextResponse.json({ success: true, data: { email: String(body.email).trim().toLowerCase() } });
  setVerifiedCookie(out, json.data.token);
  return out;
}

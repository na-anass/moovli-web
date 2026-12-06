// POST { entityId, sessionId, phone } → what this verified customer can
// choose at step 3 (V2-14). The verified-email token comes from the httpOnly
// cookie, so the options always belong to the confirmed email.
import { NextRequest, NextResponse } from "next/server";
import { API_BASE, VERIFIED_COOKIE, forwardHeaders } from "@/lib/booking/verified-email";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const token = req.cookies.get(VERIFIED_COOKIE)?.value;
  if (!token) {
    return NextResponse.json(
      { success: false, message: "Please verify your email first", details: { code: "EMAIL_NOT_VERIFIED" } },
      { status: 401 },
    );
  }
  const res = await fetch(`${API_BASE}/api/bookings/offer-options`, {
    method: "POST",
    headers: forwardHeaders(req),
    body: JSON.stringify({
      token,
      entityId: body.entityId,
      sessionId: body.sessionId,
      phone: typeof body.phone === "string" ? body.phone : undefined,
    }),
  });
  const json = await res.json().catch(() => ({}));
  return NextResponse.json(json, { status: res.status });
}

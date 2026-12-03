// GET ?entityId= → the email verified on this device (+ name/phone the studio
// knows, to prefill). DELETE → forget it ("Ce n'est pas moi").
import { NextRequest, NextResponse } from "next/server";
import { API_BASE, VERIFIED_COOKIE, clearVerifiedCookie, forwardHeaders } from "@/lib/booking/verified-email";

export async function GET(req: NextRequest) {
  const token = req.cookies.get(VERIFIED_COOKIE)?.value;
  if (!token) return NextResponse.json({ success: true, data: null });
  const entityId = req.nextUrl.searchParams.get("entityId") || undefined;
  const res = await fetch(`${API_BASE}/api/bookings/verify-email/whoami`, {
    method: "POST",
    headers: forwardHeaders(req),
    body: JSON.stringify({ token, entityId }),
  });
  if (!res.ok) {
    const out = NextResponse.json({ success: true, data: null });
    clearVerifiedCookie(out);
    return out;
  }
  const json = await res.json();
  return NextResponse.json({ success: true, data: json.data });
}

export async function DELETE() {
  const out = NextResponse.json({ success: true });
  clearVerifiedCookie(out);
  return out;
}

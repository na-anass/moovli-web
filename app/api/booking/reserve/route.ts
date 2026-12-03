// POST booking payload → forwarded to the API with the verified-email token
// from the httpOnly cookie (V2-13). The API refuses guest bookings whose
// email doesn't match the token.
import { NextRequest, NextResponse } from "next/server";
import { API_BASE, VERIFIED_COOKIE, forwardHeaders } from "@/lib/booking/verified-email";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const token = req.cookies.get(VERIFIED_COOKIE)?.value;
  const res = await fetch(`${API_BASE}/api/bookings`, {
    method: "POST",
    headers: forwardHeaders(req),
    body: JSON.stringify({ ...body, verificationToken: token }),
  });
  const json = await res.json().catch(() => ({}));
  return NextResponse.json(json, { status: res.status });
}

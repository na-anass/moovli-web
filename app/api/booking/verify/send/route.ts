// POST { email, entityId } → the API emails a 6-digit code (V2-13).
import { NextRequest, NextResponse } from "next/server";
import { API_BASE, forwardHeaders } from "@/lib/booking/verified-email";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const res = await fetch(`${API_BASE}/api/bookings/verify-email/send`, {
    method: "POST",
    headers: forwardHeaders(req),
    body: JSON.stringify({ email: body.email, entityId: body.entityId }),
  });
  const json = await res.json().catch(() => ({}));
  return NextResponse.json(json, { status: res.status });
}

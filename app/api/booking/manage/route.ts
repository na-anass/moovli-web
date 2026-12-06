// POST { entityId } → the verified customer's bookings at this studio (V2-15).
import { NextRequest } from "next/server";
import { forwardWithToken } from "@/lib/booking/verified-email";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  return forwardWithToken(req, "/api/bookings/manage/list", { entityId: body.entityId });
}

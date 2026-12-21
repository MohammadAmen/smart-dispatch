import { NextResponse } from "next/server";

import { readPhoneSessionUser } from "@/lib/auth/customer-profile";
import { readOwnedOrderLiveTrack } from "@/lib/stores/order-live-track";
import { isTrackingToken } from "@/lib/stores/tracking-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const token = new URL(request.url).searchParams.get("token")?.trim() ?? "";
  if (!isTrackingToken(token)) {
    return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });
  }

  const user = await readPhoneSessionUser();
  if (!user || user.role !== "CUSTOMER") {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  try {
    const live = await readOwnedOrderLiveTrack(token, user.id, user.phone);
    if (!live) {
      return NextResponse.json({ ok: false, error: "missing" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, live });
  } catch {
    return NextResponse.json({ ok: false, error: "unavailable" }, { status: 503 });
  }
}

import { NextResponse } from "next/server";

import { readPhoneSessionUser } from "@/lib/auth/customer-profile";
import { prisma } from "@/lib/db";
import { cancelPublicOrderByToken } from "@/lib/stores/vendor-orders";
import { isTrackingToken } from "@/lib/stores/tracking-token";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  let token = "";
  try {
    const body = (await request.json()) as { token?: unknown };
    token = typeof body.token === "string" ? body.token.trim() : "";
  } catch {
    token = "";
  }

  if (!isTrackingToken(token)) {
    return NextResponse.json({ ok: false, error: "Invalid tracking link." }, { status: 400 });
  }

  const user = await readPhoneSessionUser();
  if (!user || user.role !== "CUSTOMER") {
    return NextResponse.json({ ok: false, error: "Sign in first." }, { status: 401 });
  }

  const owned = await prisma.order.findFirst({
    where: {
      trackingToken: token,
      OR: [{ customerId: user.id }, { customerId: null, customerPhone: user.phone }],
    },
    select: { id: true },
  });
  if (!owned) {
    return NextResponse.json({ ok: false, error: "Order not found." }, { status: 404 });
  }

  try {
    const order = await cancelPublicOrderByToken(token);
    return NextResponse.json({ ok: true, order });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not cancel the order.";
    const status = message === "Order not found." ? 404 : 409;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

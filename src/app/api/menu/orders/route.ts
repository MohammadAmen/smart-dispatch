import { readPhoneSessionUser } from "@/lib/auth/customer-profile";
import { getPublicOrdersForCustomer } from "@/lib/stores/vendor-orders";
import type { VendorOrderRecord } from "@/lib/stores/order-types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface PublicOrdersResponse {
  ok: true;
  orders: VendorOrderRecord[];
}

async function loadSessionOrders(): Promise<Response> {
  const user = await readPhoneSessionUser();
  if (!user || user.role !== "CUSTOMER") {
    return Response.json({ ok: true, orders: [] } satisfies PublicOrdersResponse);
  }

  try {
    const orders = await getPublicOrdersForCustomer(user.id, user.phone);
    return Response.json({ ok: true, orders } satisfies PublicOrdersResponse);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load orders.";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function GET(): Promise<Response> {
  return loadSessionOrders();
}

export async function POST(): Promise<Response> {
  return loadSessionOrders();
}

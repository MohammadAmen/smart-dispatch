import { NextResponse } from "next/server";

import {
  createCustomerAddress,
  listCustomerAddresses,
  type CustomerAddressInput,
} from "@/lib/auth/customer-addresses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asCoord(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readInput(body: Record<string, unknown>): CustomerAddressInput {
  return {
    label: asString(body.label),
    street: asString(body.street),
    apartment: asString(body.apartment),
    notes: asString(body.notes),
    latitude: asCoord(body.latitude),
    longitude: asCoord(body.longitude),
  };
}

export async function GET(): Promise<Response> {
  try {
    const addresses = await listCustomerAddresses();
    if (!addresses) {
      return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ ok: true, addresses });
  } catch {
    return NextResponse.json({ ok: false, error: "unavailable" }, { status: 503 });
  }
}

export async function POST(request: Request): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    const parsed = (await request.json()) as unknown;
    if (typeof parsed !== "object" || parsed === null) {
      return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });
  }

  try {
    const result = await createCustomerAddress(readInput(body));
    if (!result.ok) {
      const status = result.error === "unauthorized" ? 401 : result.error === "limit" ? 409 : 400;
      return NextResponse.json({ ok: false, error: result.error }, { status });
    }
    return NextResponse.json({ ok: true, address: result.address });
  } catch {
    return NextResponse.json({ ok: false, error: "unavailable" }, { status: 503 });
  }
}

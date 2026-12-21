import { NextResponse } from "next/server";

import {
  deleteCustomerAddress,
  selectCustomerAddress,
  updateCustomerAddress,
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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  let body: Record<string, unknown> = {};
  try {
    const parsed = (await request.json()) as unknown;
    if (typeof parsed === "object" && parsed !== null) {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    body = {};
  }

  try {
    const result =
      body.select === true
        ? await selectCustomerAddress(id)
        : await updateCustomerAddress(id, readInput(body));
    if (!result.ok) {
      const status = result.error === "unauthorized" ? 401 : result.error === "missing" ? 404 : 400;
      return NextResponse.json({ ok: false, error: result.error }, { status });
    }
    return NextResponse.json({ ok: true, address: result.address });
  } catch {
    return NextResponse.json({ ok: false, error: "unavailable" }, { status: 503 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  try {
    const result = await deleteCustomerAddress(id);
    if (!result.ok) {
      const status = result.error === "unauthorized" ? 401 : 404;
      return NextResponse.json({ ok: false, error: result.error }, { status });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "unavailable" }, { status: 503 });
  }
}

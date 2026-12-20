import { NextResponse } from "next/server";

import { SESSION_COOKIE } from "@/lib/auth/constants";
import {
  loginCustomer,
  readPhoneSessionUser,
  registerCustomer,
  setupCustomerPassword,
  updateCustomerName,
  type CustomerAuthError,
} from "@/lib/auth/customer-profile";
import { encodeSession } from "@/lib/auth/session-cookie";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sessionCookie(response: NextResponse, token: string): NextResponse {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return response;
}

function errorStatus(error: CustomerAuthError): number {
  if (error === "unauthorized") {
    return 401;
  }
  if (error === "staff-phone" || error === "phone-taken" || error === "setup-required") {
    return 409;
  }
  return 400;
}

async function signedInResponse(user: {
  id: string;
  name: string;
  phone: string;
  role: "SUPER_ADMIN" | "STORE_OWNER" | "DRIVER" | "CUSTOMER" | "ADMIN" | "DISPATCHER";
}): Promise<NextResponse> {
  const token = await encodeSession({
    sub: user.id,
    role: user.role,
    name: user.name,
  });
  return sessionCookie(
    NextResponse.json({
      ok: true,
      user: { id: user.id, name: user.name, phone: user.phone, role: user.role },
    }),
    token,
  );
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export async function GET(): Promise<Response> {
  const user = await readPhoneSessionUser();
  if (!user) {
    return NextResponse.json({ ok: false, user: null }, { status: 401 });
  }

  return NextResponse.json({
    ok: true,
    user: { id: user.id, name: user.name, phone: user.phone, role: user.role },
  });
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

  const action = asString(body.action) || "login";
  const name = asString(body.name);
  const phone = asString(body.phone);
  const password = asString(body.password);
  const confirmPassword = asString(body.confirmPassword);

  try {
    if (action === "register") {
      const result = await registerCustomer({ name, phone, password, confirmPassword });
      if (!result.ok) {
        return NextResponse.json(
          { ok: false, error: result.error, name: result.name },
          { status: errorStatus(result.error) },
        );
      }
      return signedInResponse(result.user);
    }

    if (action === "setup") {
      const result = await setupCustomerPassword({ name, phone, password, confirmPassword });
      if (!result.ok) {
        return NextResponse.json({ ok: false, error: result.error }, { status: errorStatus(result.error) });
      }
      return signedInResponse(result.user);
    }

    const result = await loginCustomer({ phone, password });
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error, name: result.name },
        { status: errorStatus(result.error) },
      );
    }
    return signedInResponse(result.user);
  } catch {
    return NextResponse.json({ ok: false, error: "unavailable" }, { status: 503 });
  }
}

export async function PATCH(request: Request): Promise<Response> {
  let name = "";
  try {
    const body = (await request.json()) as { name?: unknown };
    name = asString(body.name);
  } catch {
    return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });
  }

  try {
    const result = await updateCustomerName(name);
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: errorStatus(result.error) });
    }
    const token = await encodeSession({
      sub: result.user.id,
      role: result.user.role,
      name: result.user.name,
    });
    return sessionCookie(
      NextResponse.json({
        ok: true,
        user: {
          id: result.user.id,
          name: result.user.name,
          phone: result.user.phone,
          role: result.user.role,
        },
      }),
      token,
    );
  } catch {
    return NextResponse.json({ ok: false, error: "unavailable" }, { status: 503 });
  }
}

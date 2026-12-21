import { NextResponse } from "next/server";

import { SESSION_COOKIE } from "@/lib/auth/constants";
import { readSession } from "@/lib/auth/server";
import { MENU_TRACK_COOKIE } from "@/lib/stores/menu-track-cookie";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const session = await readSession();
  if (!session) {
    return NextResponse.json({ ok: false, user: null }, { status: 401 });
  }

  return NextResponse.json({
    ok: true,
    user: {
      id: session.sub,
      name: session.name,
      role: session.role,
    },
  });
}

export async function DELETE(): Promise<Response> {
  const response = NextResponse.json({ ok: true });
  const expired = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  };
  response.cookies.set(SESSION_COOKIE, "", expired);
  response.cookies.set(MENU_TRACK_COOKIE, "", expired);
  return response;
}

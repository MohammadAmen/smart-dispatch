import "server-only";

import { randomBytes } from "node:crypto";

import { ensureCustomerAuthSchema } from "@/lib/auth/customer-auth-schema";
import { isSessionRole, type SessionRole } from "@/lib/auth/constants";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { readSession } from "@/lib/auth/server";
import { normalizePhone } from "@/lib/dispatch/whatsapp";
import { prisma } from "@/lib/db";
import { isRealCustomerPhone } from "@/lib/stores/indoor-service";

const MIN_PASSWORD = 6;
const MAX_PASSWORD = 72;
const MAX_NAME = 80;

export interface PhoneSessionUser {
  id: string;
  name: string;
  phone: string;
  role: SessionRole;
  fcmToken: string | null;
}

export type CustomerAuthError =
  | "invalid"
  | "staff-phone"
  | "phone-taken"
  | "password-mismatch"
  | "password-short"
  | "setup-required"
  | "unauthorized";

function toSessionUser(user: {
  id: string;
  name: string;
  phone: string;
  role: string;
  fcmToken: string | null;
}): PhoneSessionUser | null {
  if (!isSessionRole(user.role)) {
    return null;
  }
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    role: user.role,
    fcmToken: user.fcmToken,
  };
}

function normalizeName(name: string): string {
  return name.trim().slice(0, MAX_NAME);
}

function passwordIssue(password: string, confirm?: string): CustomerAuthError | null {
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
    return "password-short";
  }
  if (confirm != null && password !== confirm) {
    return "password-mismatch";
  }
  return null;
}

export async function readPhoneSessionUser(): Promise<PhoneSessionUser | null> {
  const session = await readSession();
  if (!session) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: session.sub },
    select: { id: true, name: true, phone: true, role: true, fcmToken: true },
  });

  if (!user || !isSessionRole(user.role) || !isRealCustomerPhone(user.phone)) {
    return null;
  }

  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    role: user.role,
    fcmToken: user.fcmToken,
  };
}

export async function registerCustomer(input: {
  name: string;
  phone: string;
  password: string;
  confirmPassword: string;
}): Promise<
  | { ok: true; user: PhoneSessionUser }
  | { ok: false; error: CustomerAuthError; name?: string }
> {
  await ensureCustomerAuthSchema();

  const name = normalizeName(input.name);
  const phone = normalizePhone(input.phone);
  const issue = passwordIssue(input.password, input.confirmPassword);
  if (name.length < 2 || !isRealCustomerPhone(phone) || issue) {
    return { ok: false, error: issue ?? "invalid" };
  }

  const existing = await prisma.user.findUnique({
    where: { phone },
    select: {
      id: true,
      name: true,
      role: true,
      customerPasswordSet: true,
    },
  });

  if (existing && existing.role !== "CUSTOMER") {
    return { ok: false, error: "staff-phone" };
  }

  if (existing?.customerPasswordSet) {
    return { ok: false, error: "phone-taken" };
  }

  if (existing) {
    return { ok: false, error: "setup-required", name: existing.name };
  }

  const suffix = phone.replace(/\D/g, "").slice(-8) || Date.now().toString(36);
  const created = await prisma.user.create({
    data: {
      name,
      email: `customer.${suffix}.${randomBytes(4).toString("hex")}@customers.smart-dispatch.local`,
      phone,
      role: "CUSTOMER",
      language: "ar",
      passwordHash: hashPassword(input.password),
      customerPasswordSet: true,
    },
    select: { id: true, name: true, phone: true, role: true, fcmToken: true },
  });

  const user = toSessionUser(created);
  if (!user) {
    return { ok: false, error: "invalid" };
  }
  return { ok: true, user };
}

export async function loginCustomer(input: {
  phone: string;
  password: string;
}): Promise<
  | { ok: true; user: PhoneSessionUser }
  | { ok: false; error: CustomerAuthError; name?: string }
> {
  await ensureCustomerAuthSchema();

  const phone = normalizePhone(input.phone);
  if (!isRealCustomerPhone(phone) || !input.password) {
    return { ok: false, error: "invalid" };
  }

  const existing = await prisma.user.findUnique({
    where: { phone },
    select: {
      id: true,
      name: true,
      phone: true,
      role: true,
      fcmToken: true,
      passwordHash: true,
      customerPasswordSet: true,
    },
  });

  if (!existing) {
    return { ok: false, error: "invalid" };
  }
  if (existing.role !== "CUSTOMER") {
    return { ok: false, error: "staff-phone" };
  }
  if (!existing.customerPasswordSet) {
    return { ok: false, error: "setup-required", name: existing.name };
  }
  if (!verifyPassword(input.password, existing.passwordHash)) {
    return { ok: false, error: "invalid" };
  }

  const user = toSessionUser(existing);
  if (!user) {
    return { ok: false, error: "invalid" };
  }
  return { ok: true, user };
}

/** First password for a legacy phone-only customer account. */
export async function setupCustomerPassword(input: {
  name: string;
  phone: string;
  password: string;
  confirmPassword: string;
}): Promise<{ ok: true; user: PhoneSessionUser } | { ok: false; error: CustomerAuthError }> {
  await ensureCustomerAuthSchema();

  const name = normalizeName(input.name);
  const phone = normalizePhone(input.phone);
  const issue = passwordIssue(input.password, input.confirmPassword);
  if (name.length < 2 || !isRealCustomerPhone(phone) || issue) {
    return { ok: false, error: issue ?? "invalid" };
  }

  const existing = await prisma.user.findUnique({
    where: { phone },
    select: {
      id: true,
      role: true,
      customerPasswordSet: true,
    },
  });

  if (!existing || existing.role !== "CUSTOMER") {
    return { ok: false, error: existing ? "staff-phone" : "invalid" };
  }
  if (existing.customerPasswordSet) {
    return { ok: false, error: "phone-taken" };
  }

  const updated = await prisma.user.update({
    where: { id: existing.id },
    data: {
      name,
      passwordHash: hashPassword(input.password),
      customerPasswordSet: true,
    },
    select: { id: true, name: true, phone: true, role: true, fcmToken: true },
  });

  const user = toSessionUser(updated);
  if (!user) {
    return { ok: false, error: "invalid" };
  }
  return { ok: true, user };
}

export async function updateCustomerName(
  name: string,
): Promise<{ ok: true; user: PhoneSessionUser } | { ok: false; error: CustomerAuthError }> {
  const sessionUser = await readPhoneSessionUser();
  if (!sessionUser || sessionUser.role !== "CUSTOMER") {
    return { ok: false, error: "unauthorized" };
  }

  const nextName = normalizeName(name);
  if (nextName.length < 2) {
    return { ok: false, error: "invalid" };
  }

  const updated = await prisma.user.update({
    where: { id: sessionUser.id },
    data: { name: nextName },
    select: { id: true, name: true, phone: true, role: true, fcmToken: true },
  });

  const user = toSessionUser(updated);
  if (!user) {
    return { ok: false, error: "invalid" };
  }
  return { ok: true, user };
}

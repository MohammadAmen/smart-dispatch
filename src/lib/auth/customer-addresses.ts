import "server-only";

import { ensureCustomerAddressSchema } from "@/lib/auth/customer-address-schema";
import { readPhoneSessionUser } from "@/lib/auth/customer-profile";
import { prisma } from "@/lib/db";

const MAX_ADDRESSES = 8;

export interface CustomerAddressRecord {
  id: string;
  label: string;
  street: string;
  apartment: string;
  notes: string;
  latitude: number | null;
  longitude: number | null;
  lastUsedAt: string;
}

export interface CustomerAddressInput {
  label: string;
  street: string;
  apartment: string;
  notes: string;
  latitude: number | null;
  longitude: number | null;
}

function asCoord(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function normalizeInput(input: CustomerAddressInput): CustomerAddressInput | null {
  const label = input.label.trim().slice(0, 40);
  const street = input.street.trim().slice(0, 180);
  if (label.length < 2 || street.length < 3) {
    return null;
  }
  return {
    label,
    street,
    apartment: input.apartment.trim().slice(0, 80),
    notes: input.notes.trim().slice(0, 240),
    latitude: asCoord(input.latitude),
    longitude: asCoord(input.longitude),
  };
}

function toRecord(row: {
  id: string;
  label: string;
  street: string;
  apartment: string;
  notes: string;
  latitude: number | null;
  longitude: number | null;
  lastUsedAt: Date;
}): CustomerAddressRecord {
  return {
    id: row.id,
    label: row.label,
    street: row.street,
    apartment: row.apartment,
    notes: row.notes,
    latitude: row.latitude,
    longitude: row.longitude,
    lastUsedAt: row.lastUsedAt.toISOString(),
  };
}

async function requireCustomerId(): Promise<string | null> {
  const user = await readPhoneSessionUser();
  if (!user || user.role !== "CUSTOMER") {
    return null;
  }
  return user.id;
}

export async function listCustomerAddresses(): Promise<CustomerAddressRecord[] | null> {
  const userId = await requireCustomerId();
  if (!userId) {
    return null;
  }
  await ensureCustomerAddressSchema();
  const rows = await prisma.customerAddress.findMany({
    where: { userId },
    orderBy: { lastUsedAt: "desc" },
  });
  return rows.map(toRecord);
}

export async function createCustomerAddress(
  input: CustomerAddressInput,
): Promise<{ ok: true; address: CustomerAddressRecord } | { ok: false; error: string }> {
  const userId = await requireCustomerId();
  if (!userId) {
    return { ok: false, error: "unauthorized" };
  }
  const next = normalizeInput(input);
  if (!next) {
    return { ok: false, error: "invalid" };
  }
  await ensureCustomerAddressSchema();
  const count = await prisma.customerAddress.count({ where: { userId } });
  if (count >= MAX_ADDRESSES) {
    return { ok: false, error: "limit" };
  }
  const row = await prisma.customerAddress.create({
    data: { userId, ...next, lastUsedAt: new Date() },
  });
  return { ok: true, address: toRecord(row) };
}

export async function updateCustomerAddress(
  id: string,
  input: CustomerAddressInput,
): Promise<{ ok: true; address: CustomerAddressRecord } | { ok: false; error: string }> {
  const userId = await requireCustomerId();
  if (!userId) {
    return { ok: false, error: "unauthorized" };
  }
  const next = normalizeInput(input);
  if (!next) {
    return { ok: false, error: "invalid" };
  }
  await ensureCustomerAddressSchema();
  const existing = await prisma.customerAddress.findFirst({ where: { id, userId } });
  if (!existing) {
    return { ok: false, error: "missing" };
  }
  const row = await prisma.customerAddress.update({
    where: { id },
    data: next,
  });
  return { ok: true, address: toRecord(row) };
}

export async function selectCustomerAddress(
  id: string,
): Promise<{ ok: true; address: CustomerAddressRecord } | { ok: false; error: string }> {
  const userId = await requireCustomerId();
  if (!userId) {
    return { ok: false, error: "unauthorized" };
  }
  await ensureCustomerAddressSchema();
  const existing = await prisma.customerAddress.findFirst({ where: { id, userId } });
  if (!existing) {
    return { ok: false, error: "missing" };
  }
  const row = await prisma.customerAddress.update({
    where: { id },
    data: { lastUsedAt: new Date() },
  });
  return { ok: true, address: toRecord(row) };
}

export async function deleteCustomerAddress(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const userId = await requireCustomerId();
  if (!userId) {
    return { ok: false, error: "unauthorized" };
  }
  await ensureCustomerAddressSchema();
  const existing = await prisma.customerAddress.findFirst({ where: { id, userId } });
  if (!existing) {
    return { ok: false, error: "missing" };
  }
  await prisma.customerAddress.delete({ where: { id } });
  return { ok: true };
}

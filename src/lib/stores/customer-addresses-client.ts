import { readCustomerOwnerId } from "@/lib/auth/customer-scope";
import {
  readCheckoutDraft,
  writeCheckoutDraft,
  type MenuCheckoutDraft,
} from "@/lib/stores/menu-checkout";

export const CUSTOMER_ADDRESSES_EVENT = "beev-customer-addresses";
const ADDRESS_CACHE_PREFIX = "sd-customer-addresses-v1:";

export interface CustomerAddress {
  id: string;
  label: string;
  street: string;
  apartment: string;
  notes: string;
  latitude: number | null;
  longitude: number | null;
  lastUsedAt: string;
}

function cacheKey(): string | null {
  const ownerId = readCustomerOwnerId();
  return ownerId ? `${ADDRESS_CACHE_PREFIX}${ownerId}` : null;
}

function asAddress(value: unknown): CustomerAddress | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "string" || typeof row.label !== "string" || typeof row.street !== "string") {
    return null;
  }
  return {
    id: row.id,
    label: row.label,
    street: row.street,
    apartment: typeof row.apartment === "string" ? row.apartment : "",
    notes: typeof row.notes === "string" ? row.notes : "",
    latitude: typeof row.latitude === "number" && Number.isFinite(row.latitude) ? row.latitude : null,
    longitude: typeof row.longitude === "number" && Number.isFinite(row.longitude) ? row.longitude : null,
    lastUsedAt: typeof row.lastUsedAt === "string" ? row.lastUsedAt : "",
  };
}

export function readCachedCustomerAddresses(): CustomerAddress[] {
  if (typeof window === "undefined") {
    return [];
  }
  const key = cacheKey();
  if (!key) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.flatMap((entry) => {
      const address = asAddress(entry);
      return address ? [address] : [];
    });
  } catch {
    return [];
  }
}

function writeCachedCustomerAddresses(addresses: CustomerAddress[]): void {
  if (typeof window === "undefined") {
    return;
  }
  const key = cacheKey();
  if (!key) {
    return;
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(addresses));
  } catch {
    // Private mode can block storage.
  }
  window.dispatchEvent(new Event(CUSTOMER_ADDRESSES_EVENT));
}

export function activeCustomerAddress(addresses = readCachedCustomerAddresses()): CustomerAddress | null {
  return addresses[0] ?? null;
}

export function applyAddressToDraft(address: CustomerAddress, draft = readCheckoutDraft()): MenuCheckoutDraft {
  return {
    ...draft,
    street: address.street,
    apartment: address.apartment,
    notes: address.notes,
    labeledAddress: address.street,
    latitude: address.latitude ?? draft.latitude,
    longitude: address.longitude ?? draft.longitude,
  };
}

export function applyActiveAddressToCheckout(): CustomerAddress | null {
  const active = activeCustomerAddress();
  if (!active) {
    return null;
  }
  writeCheckoutDraft(applyAddressToDraft(active));
  return active;
}

export async function fetchCustomerAddresses(): Promise<CustomerAddress[]> {
  const response = await fetch("/api/auth/customer/addresses", { cache: "no-store" });
  if (!response.ok) {
    return readCachedCustomerAddresses();
  }
  const body = (await response.json()) as { ok?: boolean; addresses?: unknown };
  if (!body.ok || !Array.isArray(body.addresses)) {
    return readCachedCustomerAddresses();
  }
  const addresses = body.addresses.flatMap((entry) => {
    const address = asAddress(entry);
    return address ? [address] : [];
  });
  writeCachedCustomerAddresses(addresses);
  applyActiveAddressToCheckout();
  return addresses;
}

export async function saveCustomerAddress(
  input: Omit<CustomerAddress, "id" | "lastUsedAt">,
  id?: string,
): Promise<{ ok: true; addresses: CustomerAddress[] } | { ok: false; error: string }> {
  const response = await fetch(id ? `/api/auth/customer/addresses/${id}` : "/api/auth/customer/addresses", {
    method: id ? "PATCH" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const body = (await response.json()) as { ok?: boolean; error?: string };
  if (!body.ok) {
    return { ok: false, error: body.error ?? "unavailable" };
  }
  return { ok: true, addresses: await fetchCustomerAddresses() };
}

export async function selectCustomerAddress(id: string): Promise<CustomerAddress[]> {
  await fetch(`/api/auth/customer/addresses/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ select: true }),
  });
  return fetchCustomerAddresses();
}

export async function removeCustomerAddress(id: string): Promise<CustomerAddress[]> {
  await fetch(`/api/auth/customer/addresses/${id}`, { method: "DELETE" });
  return fetchCustomerAddresses();
}

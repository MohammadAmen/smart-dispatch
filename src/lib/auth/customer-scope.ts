import { MENU_CART_KEY } from "@/lib/stores/menu-cart";
import { MENU_CHECKOUT_KEY } from "@/lib/stores/menu-checkout";
import { MENU_TRACK_STORAGE_KEY } from "@/lib/stores/menu-track-store";
import { SAVED_STORES_KEY } from "@/lib/stores/saved-stores";

const OWNER_KEY = "sd-menu-owner-v1";

export function readCustomerOwnerId(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const value = window.localStorage.getItem(OWNER_KEY)?.trim() ?? "";
    return value || null;
  } catch {
    return null;
  }
}

export function writeCustomerOwnerId(ownerId: string | null): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (!ownerId) {
      window.localStorage.removeItem(OWNER_KEY);
      return;
    }
    window.localStorage.setItem(OWNER_KEY, ownerId);
  } catch {
    // Private mode can block storage.
  }
}

export function scopedStorageKey(base: string, ownerId = readCustomerOwnerId()): string | null {
  if (!ownerId) {
    return null;
  }
  return `${base}:${ownerId}`;
}

export function cartStorageKey(): string | null {
  return scopedStorageKey(MENU_CART_KEY);
}

export function savedStoresStorageKey(): string | null {
  return scopedStorageKey(SAVED_STORES_KEY);
}

export function trackingStorageKey(): string | null {
  return scopedStorageKey(MENU_TRACK_STORAGE_KEY);
}

export function checkoutStorageKey(): string {
  return scopedStorageKey(MENU_CHECKOUT_KEY) ?? MENU_CHECKOUT_KEY;
}

/** First login on this device: move old shared keys into the signed-in account once. */
export function adoptLegacyCustomerStorage(ownerId: string): void {
  if (typeof window === "undefined" || !ownerId) {
    return;
  }
  const pairs: Array<[string, string]> = [
    [MENU_CART_KEY, `${MENU_CART_KEY}:${ownerId}`],
    [SAVED_STORES_KEY, `${SAVED_STORES_KEY}:${ownerId}`],
    [MENU_TRACK_STORAGE_KEY, `${MENU_TRACK_STORAGE_KEY}:${ownerId}`],
    [MENU_CHECKOUT_KEY, `${MENU_CHECKOUT_KEY}:${ownerId}`],
  ];
  try {
    for (const [legacy, scoped] of pairs) {
      const raw = window.localStorage.getItem(legacy);
      if (!window.localStorage.getItem(scoped) && raw) {
        window.localStorage.setItem(scoped, raw);
      }
      if (legacy !== MENU_CHECKOUT_KEY) {
        window.localStorage.removeItem(legacy);
      }
    }
  } catch {
    // Ignore quota / private mode.
  }
}

export function clearGuestCustomerStorage(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.removeItem(MENU_CART_KEY);
    window.localStorage.removeItem(SAVED_STORES_KEY);
    window.localStorage.removeItem(MENU_TRACK_STORAGE_KEY);
    window.localStorage.removeItem(OWNER_KEY);
    const guestCheckout = window.localStorage.getItem(MENU_CHECKOUT_KEY);
    if (guestCheckout) {
      try {
        const parsed: unknown = JSON.parse(guestCheckout);
        if (typeof parsed === "object" && parsed !== null) {
          const row = parsed as Record<string, unknown>;
          window.localStorage.setItem(
            MENU_CHECKOUT_KEY,
            JSON.stringify({
              phone: "",
              guestName: "",
              street: typeof row.street === "string" ? row.street : "",
              apartment: "",
              notes: "",
              labeledAddress: typeof row.labeledAddress === "string" ? row.labeledAddress : "",
              latitude: typeof row.latitude === "number" ? row.latitude : null,
              longitude: typeof row.longitude === "number" ? row.longitude : null,
            }),
          );
        }
      } catch {
        window.localStorage.removeItem(MENU_CHECKOUT_KEY);
      }
    }
  } catch {
    // Ignore.
  }
}

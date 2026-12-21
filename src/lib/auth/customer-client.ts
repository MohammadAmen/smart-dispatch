import {
  adoptLegacyCustomerStorage,
  clearGuestCustomerStorage,
  writeCustomerOwnerId,
} from "@/lib/auth/customer-scope";
import { MENU_ORDERS_CACHE_KEY, clearMenuCache } from "@/lib/menu/session-cache";
import { useMenuUiStore } from "@/stores/menu-ui-store";

export interface CustomerProfile {
  id: string;
  name: string;
  phone: string;
  role: string;
}

export const CUSTOMER_AUTH_EVENT = "beev-customer-auth";
export const CUSTOMER_READY_EVENT = "beev-customer-ready";
export const CUSTOMER_LOGOUT_EVENT = "beev-customer-logout";

let cachedProfile: CustomerProfile | null = null;
let pendingAction: (() => void) | null = null;
let inflight: Promise<CustomerProfile | null> | null = null;
let authEpoch = 0;

function hideCustomerWorkspace(): void {
  writeCustomerOwnerId(null);
  clearMenuCache(MENU_ORDERS_CACHE_KEY);
}

function bindCustomerWorkspace(profile: CustomerProfile | null): void {
  if (!profile) {
    hideCustomerWorkspace();
    clearGuestCustomerStorage();
    return;
  }
  writeCustomerOwnerId(profile.id);
  adoptLegacyCustomerStorage(profile.id);
}

export function rememberCustomerProfile(profile: CustomerProfile | null): void {
  if (profile) {
    // Drop any in-flight guest lookup so a late 401 cannot wipe the fresh session.
    authEpoch += 1;
    inflight = null;
  }
  cachedProfile = profile;
  bindCustomerWorkspace(profile);
}

export function peekCustomerProfile(): CustomerProfile | null {
  return cachedProfile;
}

/** Close the cart first so the auth sheet never sits underneath checkout. */
export function requestCustomerAuth(afterAuth?: () => void): void {
  if (typeof window === "undefined") {
    return;
  }
  pendingAction = afterAuth ?? pendingAction;
  useMenuUiStore.getState().closeCart();
  window.dispatchEvent(new Event(CUSTOMER_AUTH_EVENT));
}

export function consumePendingCustomerAction(): void {
  const next = pendingAction;
  pendingAction = null;
  next?.();
}

export function clearPendingCustomerAction(): void {
  pendingAction = null;
}

export async function fetchCustomerProfile(): Promise<CustomerProfile | null> {
  if (inflight) {
    return inflight;
  }

  const epoch = authEpoch;
  inflight = (async () => {
    try {
      const response = await fetch("/api/auth/customer", { cache: "no-store" });
      if (epoch !== authEpoch) {
        return cachedProfile;
      }
      if (!response.ok) {
        cachedProfile = null;
        hideCustomerWorkspace();
        return null;
      }
      const body = (await response.json()) as { ok?: boolean; user?: CustomerProfile };
      if (!body.ok || !body.user?.phone || !body.user.name) {
        cachedProfile = null;
        hideCustomerWorkspace();
        return null;
      }
      cachedProfile = body.user;
      bindCustomerWorkspace(body.user);
      return body.user;
    } catch {
      return cachedProfile;
    } finally {
      inflight = null;
    }
  })();

  return inflight;
}

/** True when a customer session exists. Cached hits skip the network. */
export async function ensureCustomerAuth(): Promise<boolean> {
  if (cachedProfile?.phone && cachedProfile.name) {
    return true;
  }
  const profile = await fetchCustomerProfile();
  return Boolean(profile);
}

export async function logoutCustomer(): Promise<void> {
  authEpoch += 1;
  inflight = null;
  cachedProfile = null;
  pendingAction = null;
  bindCustomerWorkspace(null);
  try {
    await fetch("/api/auth/session", { method: "DELETE" });
  } catch {
    // Cookie clear is best-effort.
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CUSTOMER_LOGOUT_EVENT));
  }
}

export async function runWhenCustomerAuthed(action: () => void): Promise<void> {
  if (await ensureCustomerAuth()) {
    action();
    return;
  }
  requestCustomerAuth(action);
}

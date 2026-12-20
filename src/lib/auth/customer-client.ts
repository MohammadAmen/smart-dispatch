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

export function rememberCustomerProfile(profile: CustomerProfile | null): void {
  cachedProfile = profile;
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

  inflight = (async () => {
    try {
      const response = await fetch("/api/auth/customer", { cache: "no-store" });
      if (!response.ok) {
        cachedProfile = null;
        return null;
      }
      const body = (await response.json()) as { ok?: boolean; user?: CustomerProfile };
      if (!body.ok || !body.user?.phone || !body.user.name) {
        cachedProfile = null;
        return null;
      }
      cachedProfile = body.user;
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
  cachedProfile = null;
  pendingAction = null;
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

import { trackingStorageKey } from "@/lib/auth/customer-scope";
import { isTrackingToken, uniqueTrackingTokens } from "@/lib/stores/tracking-token";

export const MENU_TRACK_STORAGE_KEY = "sd-menu-tokens-v1";
const MAX_STORED_TOKENS = 40;

export function readTrackingTokens(): string[] {
  if (typeof window === "undefined") {
    return [];
  }

  try {
    const key = trackingStorageKey();
    if (!key) {
      return [];
    }
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      return [];
    }

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return uniqueTrackingTokens(parsed).slice(0, MAX_STORED_TOKENS);
  } catch {
    return [];
  }
}

export function rememberTrackingToken(token: string): string[] {
  if (!isTrackingToken(token) || typeof window === "undefined") {
    return readTrackingTokens();
  }

  const next = uniqueTrackingTokens([token, ...readTrackingTokens()]).slice(0, MAX_STORED_TOKENS);
  try {
    const key = trackingStorageKey();
    if (!key) {
      return next;
    }
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Private mode can block storage.
  }
  return next;
}

export function rememberTrackingTokens(tokens: string[]): string[] {
  const next = uniqueTrackingTokens([...tokens, ...readTrackingTokens()]).slice(
    0,
    MAX_STORED_TOKENS,
  );
  if (typeof window === "undefined") {
    return next;
  }

  try {
    const key = trackingStorageKey();
    if (!key) {
      return next;
    }
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Private mode can block storage.
  }
  return next;
}

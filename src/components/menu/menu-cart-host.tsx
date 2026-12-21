"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { MenuPersistentCart } from "@/components/menu/menu-persistent-cart";
import {
  CUSTOMER_LOGOUT_EVENT,
  CUSTOMER_READY_EVENT,
  fetchCustomerProfile,
} from "@/lib/auth/customer-client";
import { publishMenuCheckoutState } from "@/lib/menu/chrome-events";
import { readPreciseLocation } from "@/lib/geo/precise-location";
import { CUSTOMER_ADDRESSES_EVENT } from "@/lib/stores/customer-addresses-client";
import {
  emptyCheckoutDraft,
  readCheckoutDraft,
  writeCheckoutDraft,
  type MenuCheckoutDraft,
} from "@/lib/stores/menu-checkout";
import { useMenuUiStore } from "@/stores/menu-ui-store";

function readDineInFlag(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  const params = new URLSearchParams(window.location.search);
  return Boolean(params.get("table") || params.get("tableId"));
}

/** Global checkout host — always mounted; opens via menu UI store. */
export function MenuCartHost(): ReactNode {
  const pathname = usePathname();
  const checkoutOpen = useMenuUiStore((state) => state.checkoutOpen);
  const setCheckoutOpen = useMenuUiStore((state) => state.setCheckoutOpen);
  const [draft, setDraft] = useState<MenuCheckoutDraft>(() => emptyCheckoutDraft());
  const [hydrated, setHydrated] = useState(false);
  const [locating, setLocating] = useState(false);
  const [dineIn, setDineIn] = useState(false);
  const writeTimer = useRef<number | null>(null);

  useEffect(() => {
    const syncDraft = (): void => {
      setDraft(readCheckoutDraft());
      setHydrated(true);
    };
    void fetchCustomerProfile().finally(syncDraft);
    window.addEventListener(CUSTOMER_READY_EVENT, syncDraft);
    window.addEventListener(CUSTOMER_LOGOUT_EVENT, syncDraft);
    window.addEventListener(CUSTOMER_ADDRESSES_EVENT, syncDraft);
    return () => {
      window.removeEventListener(CUSTOMER_READY_EVENT, syncDraft);
      window.removeEventListener(CUSTOMER_LOGOUT_EVENT, syncDraft);
      window.removeEventListener(CUSTOMER_ADDRESSES_EVENT, syncDraft);
    };
  }, []);

  useEffect(() => {
    setDineIn(readDineInFlag());
  }, [pathname]);

  useEffect(() => {
    publishMenuCheckoutState(checkoutOpen);
    return () => {
      if (checkoutOpen) {
        publishMenuCheckoutState(false);
      }
    };
  }, [checkoutOpen]);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    if (writeTimer.current != null) {
      window.clearTimeout(writeTimer.current);
    }
    writeTimer.current = window.setTimeout(() => {
      writeCheckoutDraft(draft);
      writeTimer.current = null;
    }, 180);
    return () => {
      if (writeTimer.current != null) {
        window.clearTimeout(writeTimer.current);
      }
    };
  }, [draft, hydrated]);

  const onDraftChange = useCallback((patch: Partial<MenuCheckoutDraft>): void => {
    setDraft((current) => ({ ...current, ...patch }));
  }, []);

  const locate = useCallback((): void => {
    setLocating(true);
    void readPreciseLocation({
      onProgress: (fix) => {
        setDraft((current) => ({
          ...current,
          latitude: fix.latitude,
          longitude: fix.longitude,
        }));
      },
    })
      .then((fix) => {
        setDraft((current) => ({
          ...current,
          latitude: fix.latitude,
          longitude: fix.longitude,
        }));
      })
      .catch(() => undefined)
      .finally(() => {
        setLocating(false);
      });
  }, []);

  if (dineIn) {
    return null;
  }

  return (
    <MenuPersistentCart
      draft={draft}
      locating={locating}
      checkoutOpen={checkoutOpen}
      onDraftChange={onDraftChange}
      onLocate={locate}
      onCheckoutOpenChange={setCheckoutOpen}
    />
  );
}

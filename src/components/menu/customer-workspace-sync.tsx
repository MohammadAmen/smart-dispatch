"use client";

import { useEffect } from "react";

import {
  CUSTOMER_LOGOUT_EVENT,
  CUSTOMER_READY_EVENT,
  fetchCustomerProfile,
} from "@/lib/auth/customer-client";
import { useMenuCartStore } from "@/stores/menu-cart-store";
import { useMenuUiStore } from "@/stores/menu-ui-store";
import { useSavedStoresStore } from "@/stores/saved-stores-store";

/** Rebinds cart, favorites, and order badges to the signed-in customer. */
export function CustomerWorkspaceSync(): null {
  const hydrateCart = useMenuCartStore((state) => state.hydrate);
  const hydrateSaved = useSavedStoresStore((state) => state.hydrate);

  useEffect(() => {
    const sync = (): void => {
      hydrateCart();
      hydrateSaved();
    };

    void fetchCustomerProfile().finally(sync);
    const onLogout = (): void => {
      useMenuUiStore.getState().closeCart();
      sync();
    };
    window.addEventListener(CUSTOMER_READY_EVENT, sync);
    window.addEventListener(CUSTOMER_LOGOUT_EVENT, onLogout);
    return () => {
      window.removeEventListener(CUSTOMER_READY_EVENT, sync);
      window.removeEventListener(CUSTOMER_LOGOUT_EVENT, onLogout);
    };
  }, [hydrateCart, hydrateSaved]);

  return null;
}

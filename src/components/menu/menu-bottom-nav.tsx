"use client";

import { ClipboardList, Heart, Home, ShoppingBag, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { useLocale } from "@/components/providers/locale-provider";
import {
  CUSTOMER_LOGOUT_EVENT,
  CUSTOMER_READY_EVENT,
  ensureCustomerAuth,
  fetchCustomerProfile,
  requestCustomerAuth,
} from "@/lib/auth/customer-client";
import { MENU_NAV_START_EVENT } from "@/lib/menu/chrome-events";
import { MENU_ORDERS_CACHE_KEY, readMenuCache, writeMenuCache } from "@/lib/menu/session-cache";
import { MENU_CART_KEY } from "@/lib/stores/menu-cart";
import type { VendorOrderRecord } from "@/lib/stores/order-types";
import { cn } from "@/lib/utils";
import { useMenuCartStore } from "@/stores/menu-cart-store";
import { useMenuUiStore } from "@/stores/menu-ui-store";
import { useSavedStoresStore } from "@/stores/saved-stores-store";

function isActivePath(pathname: string, href: string): boolean {
  const bare = pathname.replace(/^\/(ar|en)(?=\/|$)/, "") || "/";
  if (href === "/menu") {
    return bare === "/menu" || bare === "/menu/";
  }
  return bare === href || bare.startsWith(`${href}/`);
}

function readDineInFromLocation(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  const params = new URLSearchParams(window.location.search);
  return Boolean(params.get("table") || params.get("tableId"));
}

export function MenuBottomNav(): ReactNode {
  const { t } = useLocale();
  const pathname = usePathname() ?? "/menu";
  const router = useRouter();
  const hydrateCart = useMenuCartStore((state) => state.hydrate);
  const cartCount = useMenuCartStore((state) =>
    state.lines.reduce((sum, line) => sum + line.quantity, 0),
  );
  const hydrateSaved = useSavedStoresStore((state) => state.hydrate);
  const savedCount = useSavedStoresStore((state) => state.stores.length);
  const checkoutOpen = useMenuUiStore((state) => state.checkoutOpen);
  const [ordersCount, setOrdersCount] = useState(0);
  const [dineIn, setDineIn] = useState(false);

  useEffect(() => {
    setDineIn(readDineInFromLocation());
  }, [pathname]);

  useEffect(() => {
    let cancelled = false;

    const syncWorkspace = async (): Promise<void> => {
      hydrateCart();
      hydrateSaved();
      const profile = await fetchCustomerProfile();
      if (cancelled) {
        return;
      }
      if (!profile) {
        setOrdersCount(0);
        return;
      }
      const cached = readMenuCache<VendorOrderRecord[]>(MENU_ORDERS_CACHE_KEY);
      if (cached) {
        setOrdersCount(cached.filter((order) => order.status !== "DELIVERED" && order.status !== "CANCELED").length);
      }
      try {
        const response = await fetch("/api/menu/orders", { cache: "no-store" });
        const body = (await response.json()) as { ok?: boolean; orders?: VendorOrderRecord[] };
        if (cancelled || !body.ok || !Array.isArray(body.orders)) {
          return;
        }
        writeMenuCache(MENU_ORDERS_CACHE_KEY, body.orders);
        setOrdersCount(
          body.orders.filter((order) => order.status !== "DELIVERED" && order.status !== "CANCELED").length,
        );
      } catch {
        // Badge stays on the last known signed-in count.
      }
    };

    void syncWorkspace();
    const onStorage = (event: StorageEvent): void => {
      if (event.key === MENU_CART_KEY || event.key?.startsWith(`${MENU_CART_KEY}:`)) {
        hydrateCart();
      }
    };
    const onLogout = (): void => {
      hydrateCart();
      hydrateSaved();
      setOrdersCount(0);
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(CUSTOMER_READY_EVENT, syncWorkspace);
    window.addEventListener(CUSTOMER_LOGOUT_EVENT, onLogout);
    return () => {
      cancelled = true;
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(CUSTOMER_READY_EVENT, syncWorkspace);
      window.removeEventListener(CUSTOMER_LOGOUT_EVENT, onLogout);
    };
  }, [hydrateCart, hydrateSaved]);

  useEffect(() => {
    // Warm the primary tabs so the first tap feels local.
    for (const href of ["/menu", "/menu/favorites", "/menu/orders", "/menu/account"]) {
      router.prefetch(href);
    }
  }, [router]);

  if (dineIn) {
    return null;
  }

  const items = [
    {
      key: "account",
      href: "/menu/account" as string | null,
      label: t("menu.navAccount"),
      icon: UserRound,
      badge: 0,
      center: false,
    },
    {
      key: "favorites",
      href: "/menu/favorites" as string | null,
      label: t("menu.navFavorites"),
      icon: Heart,
      badge: savedCount,
      center: false,
    },
    {
      key: "home",
      href: "/menu" as string | null,
      label: t("menu.navHome"),
      icon: Home,
      badge: 0,
      center: true,
    },
    {
      key: "orders",
      href: "/menu/orders" as string | null,
      label: t("menu.navOrders"),
      icon: ClipboardList,
      badge: ordersCount,
      center: false,
    },
    {
      key: "cart",
      href: null as string | null,
      label: t("menu.navCart"),
      icon: ShoppingBag,
      badge: cartCount,
      center: false,
    },
  ];

  return (
    <nav
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[46] mx-auto w-full max-w-lg"
      aria-label={t("menu.navLabel")}
    >
      <div className="pointer-events-auto border-t border-slate-200/80 bg-white/95 px-2 pb-[max(0.45rem,env(safe-area-inset-bottom))] pt-1.5 shadow-[0_-10px_40px_-24px_rgba(15,23,42,0.35)] backdrop-blur-xl dark:border-slate-800 dark:bg-slate-950/95">
        <ul className="grid grid-cols-5 items-end gap-0.5">
          {items.map((item) => {
            const active = item.href ? isActivePath(pathname, item.href) : checkoutOpen && item.key === "cart";
            const Icon = item.icon;
            const homeGlow = item.center;

            const inner = (
              <>
                <span
                  className={cn(
                    "relative inline-flex items-center justify-center transition-all",
                    homeGlow
                      ? "size-12 -mt-5 rounded-full bg-amber-400 text-slate-900 shadow-lg shadow-amber-500/35"
                      : cn(
                          "size-9 rounded-2xl",
                          active
                            ? "bg-amber-400/15 text-amber-700 dark:text-amber-300"
                            : "text-slate-500 dark:text-slate-400",
                        ),
                  )}
                >
                  <Icon
                    className={cn(
                      homeGlow ? "size-5" : "size-[1.15rem]",
                      item.key === "favorites" && active && "fill-current",
                    )}
                  />
                  {item.badge > 0 ? (
                    <span className="absolute -top-1 -end-1 inline-flex min-w-[1.1rem] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold leading-4 text-white">
                      {item.badge > 9 ? "9+" : item.badge}
                    </span>
                  ) : null}
                </span>
                <span
                  className={cn(
                    "mt-0.5 max-w-full truncate text-[10px] font-semibold leading-tight",
                    active || homeGlow
                      ? "text-slate-900 dark:text-slate-100"
                      : "text-slate-500 dark:text-slate-400",
                  )}
                >
                  {item.label}
                </span>
              </>
            );

            if (!item.href) {
              return (
                <li key={item.key} className="flex justify-center">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      if (checkoutOpen) {
                        useMenuUiStore.getState().closeCart();
                        return;
                      }
                      void ensureCustomerAuth().then((ok) => {
                        if (ok) {
                          useMenuUiStore.getState().openCart();
                          return;
                        }
                        requestCustomerAuth(() => {
                          useMenuUiStore.getState().openCart();
                        });
                      });
                    }}
                    aria-expanded={checkoutOpen}
                    className="flex w-full flex-col items-center gap-0.5 px-1 py-1"
                  >
                    {inner}
                  </button>
                </li>
              );
            }

            return (
              <li key={item.key} className="flex justify-center">
                <Link
                  href={item.href}
                  prefetch
                  onClick={() => {
                    if (!active) {
                      window.dispatchEvent(new Event(MENU_NAV_START_EVENT));
                    }
                  }}
                  className="flex w-full flex-col items-center gap-0.5 px-1 py-1"
                  aria-current={active ? "page" : undefined}
                >
                  {inner}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
